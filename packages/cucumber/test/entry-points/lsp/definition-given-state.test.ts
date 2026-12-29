import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { afterAll, describe, expect, it } from 'vitest';
import { definitionWizard } from '../../../src/entry-points/lsp/wizards/definition/definition-wizard';
import { uriOf } from '../../../src/entry-points/lsp/workspace/locations';
import type { WizardStep } from '../../../src/entry-points/lsp/protocol';
import { walkRecap, type WizardAnswers } from '../../../src/entry-points/lsp/wizards/wizard-walk';
import { FEATURES, fixtureProject, SOURCES, type FixtureFile } from './fixture-project';

const translate = createTranslator(CATALOGS.en, 'en');
const roots: string[] = [];

afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

function givenOn(stepText: string, sources: readonly FixtureFile[] = SOURCES) {
  const { root, project } = fixtureProject(sources, FEATURES);
  roots.push(root);
  const feature = { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: Composed\n    Given ${stepText}\n`, line: 3 };
  return { root, wizard: definitionWizard(project, { keyword: 'Given', stepText, introduced: new Map(), withDocString: false, feature }, translate) };
}

const optionIds = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.flatMap((section) => section.options.map((option) => option.id)) : []);
const sectionLabels = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.map((section) => section.label) : []);
const writtenInto = (edit: unknown, root: string, file: string) => (edit as { changes: Record<string, { newText: string }[]> }).changes[uriOf(path.join(root, file))]?.[0]?.newText ?? '';

describe('creating a Given, from what the author wants to do', () => {
  const { root, wizard: given } = givenOn('customers is unavailable');
  const preview = (answers: WizardAnswers) => given.walk(answers).preview?.code;

  it('asks what the author wants to do first, the intents the step suggests first, with a chip per kind to filter them', () => {
    const intent = given.walk([]).current;

    expect(intent).toMatchObject({ id: 'intent', kind: 'choice', question: 'What do you want to do?', filters: ['entity', 'API', 'db', 'other', 'access', 'actor', 'auth'] });
    expect(sectionLabels(intent)).toEqual(['Suggested by the step', 'Everything else']);
    expect(optionIds(intent)[0]).toBe('apiDown');
    expect(intent?.kind === 'choice' && intent.sections.flatMap((section) => section.options).find((option) => option.id === 'scope')?.tags).toEqual(['actor', 'access']);
  });

  it('mocks an API: asks which of its calls answers, grouped by API', () => {
    const where = given.walk([['intent', 'mock']]).current;

    expect(where).toMatchObject({ id: 'target1', question: 'Which call does it answer?' });
    expect(sectionLabels(where)).toEqual(['customers']);
    expect(optionIds(where)).toEqual(['customers.addAddress']);
  });

  it('asks whether the fact lives in another system too, then the file', () => {
    expect(given.walk([['intent', 'mock'], ['target1', 'customers.addAddress'], ['payload1', '']]).current).toMatchObject({ id: 'more1', question: 'Is this fact also in another system?' });
    expect(given.walk([['intent', 'mock'], ['target1', 'customers.addAddress'], ['payload1', ''], ['more1', 'done']]).current).toMatchObject({ id: 'file' });
  });

  it('previews the stub as soon as its call is known', () => {
    expect(preview([['intent', 'mock'], ['target1', 'customers.addAddress']])).toBe("Given.Fact(\n  'customers is unavailable',\n).applyIn(\n  customers.addAddress,\n  (addAddress) => addAddress.succeedsWith(200, {}),\n);");
  });

  it('declares an API down, an unknown resource, or an error with the status asked', () => {
    const status = given.walk([['intent', 'apiError'], ['target1', 'customers.addAddress']]).current;

    expect(preview([['intent', 'apiDown'], ['target1', 'customers.addAddress']])).toContain('(addAddress) => addAddress.unavailable(),');
    expect(preview([['intent', 'unknown'], ['target1', 'customers.addAddress']])).toContain('(addAddress) => addAddress.unknownResource(),');
    expect(status).toMatchObject({ id: 'status1', question: 'Which status does it answer?' });
    expect(optionIds(status)).toContain('404');
    expect(preview([['intent', 'apiError'], ['target1', 'customers.addAddress'], ['status1', '404']])).toContain('(addAddress) => addAddress.failsWith(404),');
  });

  it('adds data to a table the database declares', () => {
    const where = given.walk([['intent', 'data']]).current;

    expect(where).toMatchObject({ id: 'target1', question: 'Which table?' });
    expect(optionIds(where)).toEqual(['orderDb.tables.order']);
    expect(preview([['intent', 'data'], ['target1', 'orderDb.tables.order']])).toContain('(orderDb) => orderDb.tables.order.insert({}),');
  });

  it('sets up any other system whole, the system the step names first, its body left to write', () => {
    expect(optionIds(given.walk([['intent', 'otherState']]).current)).toEqual(['customers', 'liveOrders', 'orderDb']);
    expect(preview([['intent', 'otherState'], ['target1', 'liveOrders']])).toContain('(liveOrders) => {\n    \n  },');
  });

  it('writes a fact in two systems as one Given.Fact applied in each, never twice in the same system', () => {
    const answers: WizardAnswers = [['intent', 'data'], ['target1', 'orderDb.tables.order'], ['rows1', ''], ['more1', 'more']];
    const both: WizardAnswers = [...answers, ['kind2', 'apiDown'], ['target2', 'customers.addAddress'], ['more2', 'done']];

    expect(given.walk(answers).current).toMatchObject({ id: 'kind2', question: 'What is it in that system?' });
    expect(optionIds(given.walk([...answers, ['kind2', 'otherState']]).current)).toEqual(['customers', 'liveOrders']);
    expect(given.walk(both).preview?.code).toBe(
      "Given.Fact(\n  'customers is unavailable',\n).applyIn(\n  orderDb,\n  (orderDb) => orderDb.tables.order.insert({}),\n).applyIn(\n  customers.addAddress,\n  (addAddress) => addAddress.unavailable(),\n);",
    );
    expect(given.walk(both).current).toMatchObject({ id: 'file' });
  });

  it('recalls the answers, each as a sentence', () => {
    const { trail, current } = given.walk([['intent', 'data'], ['target1', 'orderDb.tables.order'], ['rows1', '{ id: "o-1" }'], ['more1', 'done']]);

    expect(walkRecap(trail, current).lines.map((line) => line.text)).toEqual(['Add data to a database', '… a row of orderDb · table order', '… with { id: "o-1" }']);
  });

  it('writes the definition into its file, importing every system the fact is applied in', () => {
    const answers: WizardAnswers = [['intent', 'data'], ['target1', 'orderDb.tables.order'], ['rows1', ''], ['more1', 'more'], ['kind2', 'mock'], ['target2', 'customers.addAddress'], ['payload2', ''], ['more2', 'done'], ['file', 'steps/state.steps.ts']];
    const written = writtenInto(given.walk(answers).result?.edit, root, 'steps/state.steps.ts');

    expect(written).toContain("import { orderDb } from '../semantics/domains/order/views/order.db';");
    expect(written).toContain("import { customers } from '../semantics/systems/customers';");
    expect(written).toContain("Given.Fact(\n  'customers is unavailable',\n).applyIn(\n  orderDb,");
  });

  it('puts first the files already setting up the first system', () => {
    const file = given.walk([['intent', 'data'], ['target1', 'orderDb.tables.order'], ['rows1', ''], ['more1', 'done']]).current;

    expect(sectionLabels(file)[0]).toBe('Already used for orderDb');
    expect(optionIds(file)[0]).toBe('steps/state.steps.ts');
  });

  it('offers first the API the step names', () => {
    const apis: FixtureFile = {
      path: 'semantics/apis.ts',
      text: `
        import { Systems } from '@semantic-cucumber/system';
        export const catalog = Systems.ExternalApi.create({ backend: 'catalog', name: 'products', operations: { readProduct } });
        export const payments = Systems.ExternalApi.create({ backend: 'payments', name: 'refunds', operations: { refundPayment } });
      `,
    };

    expect(sectionLabels(givenOn('the payment provider can refund', [apis]).wizard.walk([['intent', 'mock']]).current)).toEqual(['payments', 'catalog']);
  });
});

describe('describing a business entity', () => {
  const { wizard: given } = givenOn('the order "o-1" has no owner');

  it('is suggested by what the step says the entity has, then asks where the application reads it, every kind of system together', () => {
    const where = given.walk([['intent', 'entity']]).current;

    expect(optionIds(given.walk([]).current)[0]).toBe('entity');
    expect(where).toMatchObject({ id: 'target1', question: 'Where does the application read it?' });
    expect(optionIds(where)).toEqual(['customers.addAddress', 'orderDb.tables.order', 'liveOrders']);
  });

  it('asks how an API answers, then sets the fact up there', () => {
    const answer = given.walk([['intent', 'entity'], ['target1', 'customers.addAddress']]).current;

    expect(answer).toMatchObject({ id: 'answer1', question: 'What does customers answer?' });
    expect(optionIds(answer)).toEqual(['succeeds', 'unknownResource', 'failsWith', 'unavailable']);
    expect(given.walk([['intent', 'entity'], ['target1', 'customers.addAddress'], ['answer1', 'succeeds']]).preview?.code).toContain('(addAddress, { value }) => addAddress.succeedsWith(200, {}),');
    expect(given.walk([['intent', 'entity'], ['target1', 'customers.addAddress'], ['answer1', 'failsWith'], ['status1', '404']]).preview?.code).toContain('addAddress.failsWith(404)');
  });

  it('inserts into a table, asked only its row', () => {
    expect(given.walk([['intent', 'entity'], ['target1', 'orderDb.tables.order']]).current).toMatchObject({ id: 'rows1' });
    expect(given.walk([['intent', 'entity'], ['target1', 'orderDb.tables.order'], ['rows1', '']]).current).toMatchObject({ id: 'more1' });
  });
});

describe('what a mock answers, or the row inserted, asked in the walk', () => {
  const { wizard: given } = givenOn('the order "o-1" has no owner');
  const answered: WizardAnswers = [['intent', 'entity'], ['target1', 'customers.addAddress'], ['answer1', 'succeeds']];

  it('asks what the API answers, the values of the phrase offered, and lets it wait for later', () => {
    const payload = given.walk(answered).current;

    expect(payload).toMatchObject({ id: 'payload1', kind: 'text', question: 'What does customers answer?', multiline: true, later: 'Later' });
    expect(payload?.kind === 'text' && payload.chips).toEqual([{ label: 'Phrase', chips: [{ label: 'value', title: 'The value the step gives: value, "o-1" in this step' }] }]);
  });

  it('writes the answer typed in succeeds', () => {
    expect(given.walk([...answered, ['payload1', '{ users: [{ role: "customer" }] }']]).preview?.code).toContain('(addAddress, { value }) => addAddress.succeedsWith(200, { users: [{ role: "customer" }] }),');
  });

  it('leaves succeeds empty when the answer waits for later, and says so', () => {
    const later = given.walk([...answered, ['payload1', '']]);

    expect(later.preview?.code).toContain('addAddress.succeedsWith(200, {}),');
    expect(walkRecap(later.trail, later.current).lines.map((line) => line.text)).toContain('… its answer left for later');
  });

  it('accepts an object, a list, or nothing', () => {
    expect(given.check('payload1', '')).toEqual({ ok: true });
    expect(given.check('payload1', '[{ id: order }]')).toEqual({ ok: true });
    expect(given.check('payload1', 'users')).toEqual({ ok: false, message: 'An object or a list: { items: [] }' });
  });

  it('asks the row a table gets the same way', () => {
    expect(given.walk([['intent', 'entity'], ['target1', 'orderDb.tables.order']]).current).toMatchObject({ id: 'rows1', kind: 'text', question: 'Which row does order get?', later: 'Later' });
    expect(given.walk([['intent', 'entity'], ['target1', 'orderDb.tables.order'], ['rows1', '{ id: order, owner: null }']]).preview?.code).toContain('orderDb.tables.order.insert({ id: order, owner: null }),');
  });
});

describe('the phrase of a Given, for an actor its scenario presented', () => {
  it('reads the actor the step names by the name its scenario presented, so that the definition serves any actor of the type', () => {
    const { root, project } = fixtureProject(SOURCES, FEATURES);
    roots.push(root);
    const stepText = 'customers is unavailable for Alice this week';
    const feature = { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: Composed\n    Given Alice is a customer\n    Given ${stepText}\n`, line: 4 };
    const given = definitionWizard(project, { keyword: 'Given', stepText, introduced: new Map([['Alice', 'customer']]), withDocString: false, feature }, translate);

    expect(given.walk([['intent', 'apiDown'], ['target1', 'customers.addAddress']]).preview?.code).toContain("'customers is unavailable for {customer} this week'");
  });

  const phraseOf = (stepText: string, introduced: ReadonlyMap<string, string>) => {
    const { root, project } = fixtureProject(SOURCES, FEATURES);
    roots.push(root);
    const feature = { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: Composed\n    Given ${stepText}\n`, line: 3 };
    const given = definitionWizard(project, { keyword: 'Given', stepText, introduced, withDocString: false, feature }, translate);
    return given.walk([['intent', 'apiDown'], ['target1', 'customers.addAddress']]).preview?.code ?? '';
  };

  it('keeps a quoted name a value of the step: quoted, it is data, never who the fact is about', () => {
    expect(phraseOf('customers is unavailable for "Alice"', new Map([['Alice', 'customer']]))).toContain("'customers is unavailable for {value:string}'");
  });

  it('reads as the actor the first one the step names, a presented name before a type it names later', () => {
    expect(phraseOf('customers is unavailable to Alice and the merchandiser', new Map([['Alice', 'customer']]))).toContain("'customers is unavailable to {customer} and the merchandiser'");
  });

  it('reads a presented name whole, never the shorter name it begins with', () => {
    expect(phraseOf('customers is unavailable for Alice-Marie', new Map([['Alice', 'customer'], ['Alice-Marie', 'customer']]))).toContain("'customers is unavailable for {customer}'");
  });
});

describe('a table declared as a slice', () => {
  const declaring = (tables: string): readonly FixtureFile[] => SOURCES.map((source) => ({ ...source, text: source.text.replace("order: table('order', { key: 'id' }) }", `${tables} }`) }));
  const insertTargets = (tables: string) => optionIds(givenOn('an order is waiting', declaring(tables)).wizard.walk([['intent', 'data']]).current);

  it('is never offered to add data to, whether a factory or a plain object declares it', () => {
    expect(insertTargets("order: table('order', { key: 'id' }), held: table<Order>('order', { key: 'id', where: { state: 'held' } }), late: { table: 'order', where: { state: 'late' } }")).toEqual(['orderDb.tables.order']);
  });

  it('is not mistaken for a table holding a column named where', () => {
    expect(insertTargets("order: table('order', { key: 'id', columns: { where: 'location' }, types: { where: 'string' } })")).toEqual(['orderDb.tables.order']);
  });

  it('is no place to add data in a second system when every table is a slice', () => {
    const { wizard } = givenOn('customers is unavailable', declaring("held: table('order', { where: { state: 'held' } })"));

    expect(optionIds(wizard.walk([['intent', 'apiDown'], ['target1', 'customers.addAddress'], ['more1', 'more']]).current)).not.toContain('data');
  });
});
