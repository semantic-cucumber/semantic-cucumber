import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { afterAll, describe, expect, it } from 'vitest';
import { definitionWizard } from '../../../src/entry-points/lsp/wizards/definition/definition-wizard';
import { uriOf } from '../../../src/entry-points/lsp/workspace/locations';
import type { WizardStep } from '../../../src/entry-points/lsp/protocol';
import { walkRecap, type WizardAnswers } from '../../../src/entry-points/lsp/wizards/wizard-walk';
import { fixtureProject, SOURCES, type FixtureFile } from './fixture-project';

const translate = createTranslator(CATALOGS.en, 'en');
const roots: string[] = [];
const BARE: FixtureFile[] = [{ path: 'semantics/init.ts', text: "import { initSemantics } from '@semantic-cucumber/cucumber';\n\ninitSemantics({ infra });\n" }];

afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

function givenOn(stepText: string, sources: readonly FixtureFile[] = BARE) {
  const { root, project } = fixtureProject(sources, []);
  roots.push(root);
  const feature = { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: Composed\n    Given ${stepText}\n`, line: 3 };
  return { root, wizard: definitionWizard(project, { keyword: 'Given', stepText, introduced: new Map(), withDocString: false, feature }, translate) };
}

const optionIds = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.flatMap((section) => section.options.map((option) => option.id)) : []);

/** The text a file is left with, and whether the edit creates it. */
function writtenFile(edit: unknown, root: string, relative: string): { text: string; created: boolean } | undefined {
  const uri = uriOf(path.join(root, relative));
  const { documentChanges = [] } = edit as { documentChanges?: ({ kind: 'create'; uri: string } | { textDocument: { uri: string }; edits: { newText: string }[] })[] };
  const created = documentChanges.some((change) => 'kind' in change && change.uri === uri);
  const written = documentChanges.find((change): change is { textDocument: { uri: string }; edits: { newText: string }[] } => 'textDocument' in change && change.textDocument.uri === uri);
  return written === undefined ? undefined : { text: written.edits[0]?.newText ?? '', created };
}

const NEW_CUSTOMERS: WizardAnswers = [
  ['target1', 'newSystem'],
  ['systemKind1', 'ExternalApi'],
  ['systemName1', 'customers'],
  ['operationName1', 'readOrderItems'],
  ['route1', 'GET /orders/:orderId/items'],
  ['reads1', 'query'],
];

describe('declaring a system on the way', () => {
  it('offers only the new system where the project declares none', () => {
    const where = givenOn('the order "o-1" has no items').wizard.walk([['intent', 'entity']]).current;

    expect(optionIds(where)).toEqual([]);
    expect(where?.kind === 'choice' && where.pinned.map((option) => [option.id, option.label])).toEqual([['newSystem', 'New system…']]);
  });

  it('asks its kind when several fit', () => {
    const kind = givenOn('the order "o-1" has no items').wizard.walk([['intent', 'entity'], ['target1', 'newSystem']]).current;

    expect(kind).toMatchObject({ id: 'systemKind1', question: 'What kind of system?' });
    expect(optionIds(kind)).toEqual(['ExternalApi', 'SqlDatabase', 'DocumentDatabase']);
  });

  it('declares the API as generate system writes one, its call declared, then sets the fact up in that call', () => {
    const { root, wizard: entity } = givenOn('the order "o-1" has no items');
    const done = entity.walk([['intent', 'entity'], ...NEW_CUSTOMERS, ['answer1', 'succeeds'], ['payload1', ''], ['file', 'steps/order.steps.ts']]);

    expect(entity.walk([['intent', 'entity'], ...NEW_CUSTOMERS]).current).toMatchObject({ id: 'answer1', question: 'What does customers answer?' });
    expect(done.current).toBeUndefined();
    expect(done.preview?.code).toContain('customers.readOrderItems,\n  (readOrderItems, { value }) => readOrderItems.succeedsWith(200, {}),');
    expect(writtenFile(done.result?.edit, root, 'semantics/systems/customers.ts')).toEqual({
      created: true,
      text: [
        "import { Operation, Systems } from '@semantic-cucumber/system';",
        '',
        'const readOrderItems = Operation.query({',
        "  description: 'Read order items',",
        "  match: { method: 'GET', path: '/orders/:orderId/items' },",
        '});',
        '',
        'export const customers = Systems.ExternalApi.create({',
        "  name: 'customers',",
        '  operations: { readOrderItems },',
        '});',
        '',
      ].join('\n'),
    });
    expect(writtenFile(done.result?.edit, root, 'steps/order.steps.ts')?.text).toContain("import { customers } from '../semantics/systems/customers';");
    expect(done.files?.map((file) => [file.path, file.why])).toContainEqual(['semantics/systems/customers.ts', 'Declares the external API customers.']);
  });

  it('declares a call that changes something as a command', () => {
    const { root, wizard: given } = givenOn('customers can add the address');
    const done = given.walk([['intent', 'mock'], ['target1', 'newSystem'], ['systemName1', 'customers'], ['operationName1', 'addAddress'], ['route1', 'POST /customers/me/addresses'], ['reads1', 'command'], ['payload1', ''], ['file', 'steps/order.steps.ts']]);

    expect(writtenFile(done.result?.edit, root, 'semantics/systems/customers.ts')?.text).toContain('const addAddress = Operation.command({');
  });

  it('tells the system declared on the way one level in, each answer a line, with where it stands while it is declared', () => {
    const { wizard: entity } = givenOn('the order "o-1" has no items');
    const declaring = entity.walk([['intent', 'entity'], ['target1', 'newSystem'], ['systemKind1', 'ExternalApi'], ['systemName1', 'customers']]);
    const declared = entity.walk([['intent', 'entity'], ...NEW_CUSTOMERS]);

    expect(walkRecap(declaring.trail, declaring.current)).toEqual({
      lines: [
        { text: 'Describe a business entity', index: 0 },
        { text: '… in a new external API', index: 2 },
        { text: 'Named customers', index: 3, depth: 1 },
      ],
      heading: 'Declaring the system — Call (2/4)',
    });
    expect(walkRecap(declared.trail, declared.current).lines.map((line) => [line.text, line.depth ?? 0])).toEqual([
      ['Describe a business entity', 0],
      ['… in a new external API', 0],
      ['Named customers', 1],
      ['Calls readOrderItems', 1],
      ['At GET /orders/:orderId/items', 1],
      ['It only reads', 1],
    ]);
  });

  it('tells a database view declared on the way one level in, its key or the lack of one', () => {
    const { wizard: data } = givenOn('an order "o-1" exists');
    const keyed = data.walk([['intent', 'data'], ['target1', 'newSystem'], ['systemKind1', 'SqlDatabase'], ['systemName1', 'order'], ['table1', 'order'], ['key1', 'id']]);
    const unkeyed = data.walk([['intent', 'data'], ['target1', 'newSystem'], ['systemKind1', 'SqlDatabase'], ['systemName1', 'order'], ['table1', 'order'], ['key1', '']]);
    const nested = (walk: typeof keyed) => walkRecap(walk.trail, walk.current).lines.filter((line) => line.depth === 1).map((line) => line.text);

    expect(nested(keyed)).toEqual(['Named order', 'Table order', 'Keyed by id']);
    expect(nested(unkeyed)).toEqual(['Named order', 'Table order', 'With no key']);
  });

  it('asks a document database for its collection, a SQL one for its table', () => {
    const { wizard: data } = givenOn('an order "o-1" exists');
    const declaring = (kind: string) => [['intent', 'data'], ['target1', 'newSystem'], ['systemKind1', kind], ['systemName1', 'order']] as WizardAnswers;
    const collected = data.walk([...declaring('DocumentDatabase'), ['table1', 'orders'], ['key1', 'id']]);

    expect(data.walk(declaring('DocumentDatabase')).current).toMatchObject({ label: 'Collection', question: 'Which collection?' });
    expect(data.walk(declaring('SqlDatabase')).current).toMatchObject({ label: 'Table', question: 'Which table?' });
    expect(walkRecap(collected.trail, collected.current).lines.filter((line) => line.depth === 1).map((line) => line.text)).toEqual(['Named order', 'Collection orders', 'Keyed by id']);
  });

  it('previews the declaration as it is answered', () => {
    const { wizard: entity } = givenOn('the order "o-1" has no items');

    expect(entity.walk([['intent', 'entity'], ['target1', 'newSystem'], ['systemKind1', 'ExternalApi'], ['systemName1', 'customers']]).preview).toMatchObject({ title: 'System preview', file: 'semantics/systems/customers.ts' });
    expect(entity.walk([['intent', 'entity'], ['target1', 'newSystem'], ['systemKind1', 'ExternalApi'], ['systemName1', 'customers']]).preview?.code).toContain('export const customers = Systems.ExternalApi.create({');
    expect(entity.walk([['intent', 'entity'], ...NEW_CUSTOMERS.slice(0, 4)]).preview?.code).toContain("const readOrderItems = Operation.…({\n  description: 'Read order items',\n});");
    expect(entity.walk([['intent', 'entity'], ...NEW_CUSTOMERS.slice(0, 5)]).preview?.code).toContain("const readOrderItems = Operation.…({\n  description: 'Read order items',\n  match: { method: 'GET', path: '/orders/:orderId/items' },");
  });

  it('asks no kind when the intent says it: an API to mock', () => {
    expect(givenOn('customers can add the address').wizard.walk([['intent', 'mock'], ['target1', 'newSystem']]).current).toMatchObject({ id: 'systemName1', question: 'Its name?' });
  });

  it('declares a database view as generate table writes one, keyed, the facet inserting into its table', () => {
    const { root, wizard: given } = givenOn('an order "o-1" exists');
    const done = given.walk([
      ['intent', 'data'],
      ['target1', 'newSystem'],
      ['systemKind1', 'SqlDatabase'],
      ['systemName1', 'order'],
      ['table1', 'order'],
      ['key1', 'id'],
      ['rows1', ''],
      ['file', 'steps/order.steps.ts'],
    ]);

    expect(done.preview?.code).toContain('(orderDb, { value }) => orderDb.tables.order.insert({}),');
    expect(writtenFile(done.result?.edit, root, 'semantics/systems/order.db.ts')).toMatchObject({ created: true });
    expect(writtenFile(done.result?.edit, root, 'semantics/systems/order.db.ts')?.text).toContain("order: table<OrderRow>('order', { key: 'id' }),");
    expect(done.files?.map((file) => [file.path, file.why])).toContainEqual(['semantics/systems/order.db.ts', 'Declares the SQL database orderDb.']);
  });

  it('checks the names typed while declaring', () => {
    const { wizard: given } = givenOn('x', SOURCES);

    expect(given.check('systemName1', 'my api')).toEqual({ ok: false, message: 'A name the code can use: accounts, order' });
    expect(given.check('systemName1', 'customers')).toEqual({ ok: false, message: 'The project already has a system named customers' });
    expect(given.check('systemName1', 'payments')).toEqual({ ok: true });
    expect(given.check('route1', '/orders')).toEqual({ ok: false, message: 'A method, then the path: GET /orders/:orderId/items' });
    expect(given.check('route1', 'get /orders/:id')).toEqual({ ok: true });
    expect(given.check('key1', '')).toEqual({ ok: true });
  });
});

describe('the route of an external API declared on the way', () => {
  const PAYMENTS: FixtureFile = {
    path: 'semantics/systems/payments.ts',
    text: `
      import { Operation, Systems } from '@semantic-cucumber/system';
      const refundThePayment = Operation.command({ description: 'Refund a payment', match: { method: 'POST', path: '/refunds/:paymentId' } });
      export const payments = Systems.ExternalApi.create({ backend: 'payments', name: 'refunds', operations: { refundPayment: refundThePayment } });
    `,
  };
  const TO_ROUTE: WizardAnswers = [['intent', 'mock'], ['target1', 'newSystem'], ['systemKind1', 'ExternalApi'], ['systemName1', 'refunder'], ['operationName1', 'refund']];

  function routeCheckOn(sources: readonly FixtureFile[]) {
    const { wizard } = givenOn('the payment "p-1" is refunded', sources);
    wizard.walk(TO_ROUTE);
    return (route: string) => wizard.check('route1', route);
  }

  // The run refuses two APIs answering one call on the mock server they share: it could not tell whose mock answered.
  it('refuses a route another API of the project answers on the same mock server, naming the operation to choose instead', () => {
    const check = routeCheckOn([...BARE, PAYMENTS]);

    expect(check('POST /refunds/p-1')).toEqual({ ok: false, message: 'payments.refundPayment already answers POST /refunds/:paymentId on the mock server this API would share: that operation rather than a new system' });
    expect(check('GET /refunds/p-1')).toEqual({ ok: true });
    expect(check('POST /refunds')).toEqual({ ok: true });
  });

  it('accepts the route of an API mounted elsewhere on the mock server', () => {
    const MOUNTED: FixtureFile = { path: 'semantic-cucumber.json', text: JSON.stringify({ mocks: { mountPoints: { payments: { at: '/payments' } } } }) };

    expect(routeCheckOn([...BARE, PAYMENTS, MOUNTED])('POST /refunds/p-1')).toEqual({ ok: true });
  });

  it('accepts the route of a new API the project mounts elsewhere under the name it is given', () => {
    const MOUNTED: FixtureFile = { path: 'semantic-cucumber.json', text: JSON.stringify({ mocks: { mountPoints: { refunder: { at: '/refunder' } } } }) };

    expect(routeCheckOn([...BARE, PAYMENTS, MOUNTED])('POST /refunds/p-1')).toEqual({ ok: true });
  });

  it('refuses the route another new API of the same definition already answers', () => {
    const { wizard } = givenOn('the payment "p-1" is refunded', [...BARE, PAYMENTS]);
    wizard.walk([...TO_ROUTE, ['route1', 'POST /orders'], ['reads1', 'command'], ['payload1', ''], ['more1', 'more'], ['kind2', 'mock'], ['target2', 'newSystem'], ['systemKind2', 'ExternalApi'], ['systemName2', 'stock'], ['operationName2', 'reserve']]);

    expect(wizard.check('route2', 'POST /orders')).toEqual({ ok: false, message: 'refunder.refund already answers POST /orders on the mock server this API would share: that operation rather than a new system' });
    expect(wizard.check('route2', 'POST /stock')).toEqual({ ok: true });
  });
});
