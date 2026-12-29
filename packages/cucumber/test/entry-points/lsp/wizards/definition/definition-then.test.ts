import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { afterAll, describe, expect, it } from 'vitest';
import { definitionWizard } from '../../../../../src/entry-points/lsp/wizards/definition/definition-wizard';
import { uriOf } from '../../../../../src/entry-points/lsp/workspace/locations';
import type { WizardStep } from '../../../../../src/entry-points/lsp/protocol';
import type { WizardAnswers } from '../../../../../src/entry-points/lsp/wizards/wizard-walk';
import { FEATURES, fixtureProject, SOURCES, type FixtureFile } from '../../fixture-project';

const translate = createTranslator(CATALOGS.en, 'en');
const roots: string[] = [];

afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
});

function thenOn(sources: readonly FixtureFile[], stepText: string, features: readonly FixtureFile[] = FEATURES) {
  const { root, project } = fixtureProject(sources, features);
  roots.push(root);
  const feature = { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: Composed\n    Then ${stepText}\n`, line: 3 };
  return { root, wizard: definitionWizard(project, { keyword: 'Then', stepText, introduced: new Map(), withDocString: false, feature }, translate) };
}

/** A Then written last in a scenario of its own, after the steps given. */
function thenAfter(sources: readonly FixtureFile[], before: readonly string[], stepText: string) {
  const { root, project } = fixtureProject(sources, FEATURES);
  roots.push(root);
  const text = ['Feature: New', '', '  Scenario: Composed', ...before.map((step) => `    ${step}`), `    Then ${stepText}`, ''].join('\n');
  const feature = { uri: uriOf(path.join(root, 'features/new.feature')), text, line: 3 + before.length };
  return { root, wizard: definitionWizard(project, { keyword: 'Then', stepText, introduced: new Map(), withDocString: false, feature }, translate) };
}

const optionIds = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.flatMap((section) => section.options.map((option) => option.id)) : []);
const labels = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.sections.flatMap((section) => section.options.map((option) => option.label)) : []);
const writtenInto = (edit: unknown, root: string, file: string) => {
  const uri = uriOf(path.join(root, file));
  const { changes, documentChanges } = edit as { changes?: Record<string, { newText: string }[]>; documentChanges?: { textDocument?: { uri: string }; edits?: { newText: string }[] }[] };
  return changes?.[uri]?.[0]?.newText ?? documentChanges?.find((change) => change.textDocument?.uri === uri)?.edits?.[0]?.newText ?? '';
};

const FACTS: FixtureFile = {
  path: 'steps/fact.steps.ts',
  text: `
    import { Then } from '@semantic-cucumber/cucumber';
    Then.Fact('the order is kept').holdsIn(orderDb, async (db) => db.kept());
    Then.Fact('the order is still kept').holdsIn(orderDb, async (db) => db.kept());
    Then.Fact('the order is renamed').updatedIn(orderDb.tables.order, (updated) => updated);
  `,
};

describe('creating a Then', () => {
  const { root, wizard: then } = thenOn([...SOURCES, FACTS], 'the order "o-1" is archived');

  // The order says what a check is, not how often the project writes it: the count is shown, it sorts nothing.
  it('asks what the author wants to check, grouped by what it checks, each intent naming the check it writes', () => {
    const operation = then.walk([]).current;

    expect(operation).toMatchObject({ id: 'operation', question: 'What do you want to check?', filters: ['screen', 'API', 'message', 'db', 'state'] });
    expect(operation?.kind === 'choice' && operation.sections.map((section) => [section.label, section.options.map((option) => [option.label, option.description])])).toEqual([
      [
        'What happened — or did not',
        [
          ['The screen showed it', 'Then.Fact(…).appears · 0 in the project'],
          ['An API was called', 'Then.Fact(…).requested · 0 in the project'],
          ['A message was sent', 'Then.Fact(…).sent · 0 in the project'],
          ['A row was created', 'Then.Fact(…).createdIn · 0 in the project'],
          ['A row was changed', 'Then.Fact(…).updatedIn · 1 in the project'],
          ['A row was removed', 'Then.Fact(…).removedFrom · 0 in the project'],
        ],
      ],
      ['What is true afterwards', [['Something is in a state', 'Then.Fact(…).holdsIn · 2 in the project']]],
    ]);
  });

  it('offers the answer the actor got where the phrase names the actor who reads it, written by .of', () => {
    const operation = thenOn([...SOURCES, FACTS], 'the customer is answered the order "42"').wizard.walk([]).current;

    expect(operation?.kind === 'choice' && operation.sections[0]).toMatchObject({ label: 'What the actor got back', options: [{ id: 'Result', description: 'Then.Result(…).of · 0 in the project' }] });
  });

  it('says where each check reads', () => {
    const operation = then.walk([]).current;
    const details = Object.fromEntries(operation?.kind === 'choice' ? operation.sections.flatMap((section) => section.options.map((option) => [option.id, option.detail])) : []);

    expect(details['createdIn']).toBe('Checks the rows the use case created in a table, or that none was');
    expect(details['sent']).toBe('Checks the messages the application sent — a mail, a message on a bus, a push — or that none was');
    expect(details['holdsIn']).toBe('Reads a system after the use case — a state, not a change');
  });

  it('marks what the step says it checks, first of its group, the groups kept in their order', () => {
    const suggested = (stepText: string) => {
      const step = thenOn([...SOURCES, FACTS], stepText).wizard.walk([]).current;
      const marked = step?.kind === 'choice' ? step.sections.flatMap((section) => section.options.filter((option) => option.suggested === true).map((option) => [option.id, section.options[0]?.id])) : [];
      expect(marked.every(([id, first]) => id === first)).toBe(true);
      const namesAnActor = /\bcustomer\b/.test(stepText);
      expect(step?.kind === 'choice' && step.sections.map((section) => section.label)).toEqual([...(namesAnActor ? ['What the actor got back'] : []), 'What happened — or did not', 'What is true afterwards']);
      return marked[0]?.[0];
    };

    expect(suggested('the order "o-1" is now "ARCHIVED"')).toBe('updatedIn');
    expect(suggested('an order is recorded')).toBe('createdIn');
    expect(suggested('the order is removed')).toBe('removedFrom');
    expect(suggested('the customers service is asked to add the address')).toBe('requested');
    expect(suggested('the customer is told by mail')).toBe('sent');
    expect(suggested('the customer sees the order')).toBe('appears');
    expect(suggested('the order is still kept')).toBe('holdsIn');
    expect(suggested('the customer is answered the order')).toBe('Result');
    expect(suggested('the order "o-1" is archived')).toBeUndefined();
  });

  it('puts the absence first when the step says it did not happen', () => {
    expect(labels(thenOn([...SOURCES, FACTS], 'no order is ever recorded').wizard.walk([['operation', 'createdIn']]).current)).toEqual(['It did not happen', 'It happened']);
  });

  it('proves a fact by each of its effects: one Then.Fact, a check per effect, never the same effect twice', () => {
    const first: WizardAnswers = [['operation', 'updatedIn'], ['occurrence', 'present'], ['system', 'orderDb'], ['part', 'tables.order']];
    const second: WizardAnswers = [...first, ['more1', 'more']];
    const both: WizardAnswers = [...second, ['operation2', 'requested'], ['occurrence2', 'absent'], ['budget2', 'immediately'], ['system2', 'customers'], ['part2', 'addAddress'], ['more2', 'done']];
    const written = writtenInto(then.walk([...both, ['file', 'steps/fact.steps.ts']]).result?.edit, root, 'steps/fact.steps.ts');

    expect(then.walk(first).current).toMatchObject({
      id: 'more1',
      question: 'Does this fact have another effect to check?',
      hint: 'Already checked: .updatedIn(orderDb.tables.order). Each effect is its own check, in the same Then.',
    });
    expect(then.walk(second).current).toMatchObject({ id: 'operation2', question: 'What else shows it?' });
    expect(optionIds(then.walk(second).current)).not.toContain('Result');
    const created: WizardAnswers = [...second, ['operation2', 'createdIn'], ['occurrence2', 'present']];
    expect(optionIds(then.walk(created).current)).toContain('orderDb');
    expect(optionIds(then.walk([...created, ['system2', 'orderDb']]).current)).toEqual(['tables.order']);
    const updatedAgain: WizardAnswers = [...second, ['operation2', 'updatedIn'], ['occurrence2', 'present']];
    expect(optionIds(then.walk(updatedAgain).current)).not.toContain('orderDb');
    expect(then.walk(both).preview?.code).toBe(
      "Then.Fact(\n  'the order {value:string} is archived',\n).updatedIn(\n  orderDb.tables.order,\n  (updated, { value }) => {\n    \n  },\n).not.requested(\n  customers.addAddress,\n  immediately(),\n);",
    );
    expect(then.walk(both).current).toMatchObject({ id: 'file' });
    expect(written).toContain("import { immediately, Then } from '@semantic-cucumber/cucumber';");
    expect(written).toContain("import { orderDb } from '../semantics/domains/order/views/order.db';");
    expect(written).toContain("import { customers } from '../semantics/systems/customers';");
  });

  it('shows the code as it stands while the other systems are asked', () => {
    expect(then.walk([['operation', 'updatedIn'], ['occurrence', 'present'], ['system', 'orderDb'], ['part', 'tables.order']]).preview?.code).toContain(').updatedIn(\n  orderDb.tables.order,');
  });

  it('asks nothing more after the answer the actor got: a Result is no fact', () => {
    expect(thenOn([...SOURCES, FACTS], 'the customer is answered the order "42"').wizard.walk([['operation', 'Result']]).current).toMatchObject({ id: 'file' });
  });

  it('opens the answer to any actor, whatever type the step names: a Result follows the actor of the When', () => {
    const answered = thenOn([...SOURCES, FACTS], 'the customer is answered the order "42"').wizard.walk([['operation', 'Result']]);

    expect(answered.preview?.code).toBe("Then.Result(\n  'the {actor} is answered the order {value:string}',\n).of([], (result, { actor, value }) => {\n  \n});");
  });

  it('names the use case the When of the scenario plays, and imports it', () => {
    const { root: written, wizard } = thenAfter([...SOURCES, FACTS], ['When a customer lists the orders'], 'the customer is answered the order "42"');
    const answered = wizard.walk([['operation', 'Result']]);

    expect(answered.current).toMatchObject({ id: 'file' });
    expect(answered.preview?.code).toBe("Then.Result(\n  'the {actor} is answered the order {value:string}',\n).of(listOrders, (result, { actor, value }) => {\n  \n});");
    expect(writtenInto(wizard.walk([['operation', 'Result'], ['file', 'steps/fact.steps.ts']]).result?.edit, written, 'steps/fact.steps.ts')).toContain("import { listOrders } from '../semantics/domains/order/use-cases';");
  });

  it('names the use case the actor of the phrase played, when another actor played another one', () => {
    const answered = thenAfter([...SOURCES, FACTS], ['When a merchandiser deletes the order "42"', 'And a customer lists the orders'], 'the customer is answered the order "42"').wizard.walk([['operation', 'Result']]);

    expect(answered.current).toMatchObject({ id: 'file' });
    expect(answered.preview?.code).toContain(').of(listOrders, (result, { actor, value }) => {');
  });

  it('asks which use case is read when the actor of the phrase played several, offering those alone', () => {
    const { wizard } = thenAfter([...SOURCES, FACTS], ['When a customer lists the orders', 'And a customer deletes the order "42"'], 'the customer is answered the order "42"');
    const asked = wizard.walk([['operation', 'Result']]).current;

    expect(asked).toMatchObject({ id: 'resultOf', question: 'Which use case does the phrase read the result of?' });
    expect(optionIds(asked)).toEqual(['listOrders', 'deleteOrder']);
    expect(wizard.walk([['operation', 'Result'], ['resultOf', 'deleteOrder']]).preview?.code).toContain(').of(deleteOrder, (result, { actor, value }) => {');
  });

  it('reads what the actor of the When played, not an actor the When only names', () => {
    const ON_BEHALF: FixtureFile = { path: 'steps/behalf.steps.ts', text: "import { When } from '@semantic-cucumber/cucumber';\nWhen.ActorPerforms('(the ){who:actor} deletes the order of the {owner:actor}', ({ who }) => who.performs(deleteOrder, { id: '42' }));\n" };
    const answered = thenAfter([...SOURCES, FACTS, ON_BEHALF], ['When the merchandiser deletes the order of the customer', 'And a customer lists the orders'], 'the customer is answered the order "42"').wizard.walk([['operation', 'Result']]);

    expect(answered.current).toMatchObject({ id: 'file' });
    expect(answered.preview?.code).toContain(').of(listOrders, (result, { actor, value }) => {');
  });

  it('reads what the actor of the When played when its definition renames the actor it receives', () => {
    const RENAMED: FixtureFile = { path: 'steps/renamed.steps.ts', text: "import { When } from '@semantic-cucumber/cucumber';\nWhen.ActorPerforms('(a ){actor} browses the orders', ({ actor: shopper }) => shopper.performs(listOrders));\n" };
    const answered = thenAfter([...SOURCES, FACTS, RENAMED], ['When a customer browses the orders'], 'the customer is answered the order "42"').wizard.walk([['operation', 'Result']]);

    expect(answered.current).toMatchObject({ id: 'file' });
    expect(answered.preview?.code).toContain(').of(listOrders, (result, { actor, value }) => {');
  });

  it('reads the result of the first actor the phrase names, as the run does', () => {
    const answered = thenAfter([...SOURCES, FACTS], ['When a merchandiser deletes the order "42"', 'And a customer lists the orders'], 'the customer is answered the order of the merchandiser').wizard.walk([['operation', 'Result']]);

    expect(answered.current).toMatchObject({ id: 'file' });
    expect(answered.preview?.code).toContain('.of(listOrders, ');
  });

  it('names no use case when the actor of the phrase played none before it', () => {
    const answered = thenAfter([...SOURCES, FACTS], ['When a merchandiser lists the orders'], 'the customer is answered the order "42"').wizard.walk([['operation', 'Result']]);

    expect(answered.preview?.code).toContain(').of([], (result, { actor, value }) => {');
  });

  it('counts neither a use case a Given plays nor one played after the step', () => {
    const SETUP: FixtureFile = { path: 'steps/setup.steps.ts', text: "import { Given } from '@semantic-cucumber/cucumber';\nGiven.Fact('a customer has deleted the order {id:string}', ({ id }) => customer.performs(deleteOrder, { id }));\n" };
    const { root, project } = fixtureProject([...SOURCES, FACTS, SETUP], FEATURES);
    roots.push(root);
    const text = 'Feature: New\n\n  Scenario: Composed\n    Given a customer has deleted the order "42"\n    When a customer lists the orders\n    Then the customer is answered the order "42"\n    When a customer deletes the order "42"\n';
    const wizard = definitionWizard(project, { keyword: 'Then', stepText: 'the customer is answered the order "42"', introduced: new Map(), withDocString: false, feature: { uri: uriOf(path.join(root, 'features/new.feature')), text, line: 5 } }, translate);

    expect(wizard.walk([['operation', 'Result']]).preview?.code).toContain(').of(listOrders, (result, { actor, value }) => {');
  });

  it('offers the systems of the family the verb reads, and an observable written by hand, which says its own', () => {
    const happened = (operation: string) => then.walk([['operation', operation], ['occurrence', 'present']]).current;

    expect(optionIds(happened('updatedIn')).sort()).toEqual(['liveOrders', 'orderDb']);
    expect(optionIds(happened('requested')).sort()).toEqual(['customers', 'liveOrders']);
    expect(optionIds(happened('sent'))).toEqual(['liveOrders']);
    expect(optionIds(happened('holdsIn'))).toEqual(expect.arrayContaining(['orderDb', 'customers', 'liveOrders']));
  });

  it('asks whether the change happened, then when an absence is read', () => {
    const budget = then.walk([['operation', 'createdIn'], ['occurrence', 'absent'], ['system', 'orderDb'], ['part', 'tables.order']]).current;

    expect(labels(then.walk([['operation', 'createdIn']]).current)).toEqual(['It happened', 'It did not happen']);
    expect(budget).toMatchObject({ id: 'budget', question: 'Allow a safety margin?' });
    expect(optionIds(budget)).toEqual(['immediately', 'throughout']);
  });

  it('writes the absence of a change, importing when it is read', () => {
    const walk = then.walk([['operation', 'createdIn'], ['occurrence', 'absent'], ['budget', 'throughout'], ['duration', '3s'], ['system', 'orderDb'], ['part', 'tables.order'], ['more1', 'done'], ['file', 'steps/fact.steps.ts']]);

    expect(walk.preview?.code).toContain(").not.createdIn(\n  orderDb.tables.order,\n  throughout('3s'),\n);");
    expect(writtenInto(walk.result?.edit, root, 'steps/fact.steps.ts')).toContain("import { Then, throughout } from '@semantic-cucumber/cucumber';");
  });

  it('asks whether what .holdsIn reads is there, and writes what is not there read once, by a reading of the step', () => {
    const walk = then.walk([['operation', 'holdsIn'], ['occurrence', 'absent'], ['budget', 'immediately'], ['system', 'orderDb'], ['part', 'whole'], ['more1', 'done'], ['file', 'steps/fact.steps.ts']]);

    expect(labels(then.walk([['operation', 'holdsIn']]).current)).toEqual(['It is there', 'It is not there']);
    expect(then.walk([['operation', 'holdsIn'], ['occurrence', 'absent'], ['system', 'orderDb'], ['part', 'whole']]).current).toMatchObject({ id: 'budget' });
    expect(walk.preview?.code).toContain(').holdsIn(\n  orderDb,\n  (orderDb, { value }) => {\n    \n  },\n  (read, { value }) => {\n    // read.should.beEmpty() passes when the reading returned no row.\n    \n  },\n);');
    expect(writtenInto(walk.result?.edit, root, 'steps/fact.steps.ts')).toContain("import { Then } from '@semantic-cucumber/cucumber';");
  });

  it('does not warn of a value the callback of an absence read by .holdsIn receives', () => {
    const { wizard } = thenOn([...SOURCES, FACTS], 'the session "s-42" is closed');
    const read = wizard.walk([['operation', 'holdsIn'], ['occurrence', 'absent'], ['budget', 'immediately'], ['system', 'orderDb'], ['part', 'whole'], ['more1', 'done']]);

    expect(read.preview?.code).toContain('(orderDb, { value }) => {');
    expect(read.warnings).toBeUndefined();
  });

  it('still warns of a value an absence without a callback leaves unread', () => {
    const { wizard } = thenOn([...SOURCES, FACTS], 'the order "o-1" is not renamed');
    const unread = wizard.walk([['operation', 'updatedIn'], ['occurrence', 'absent'], ['budget', 'immediately'], ['system', 'orderDb'], ['part', 'tables.order'], ['more1', 'done']]);

    expect(unread.warnings).toEqual(['The step gives {value}, which this check does not use: rewrite the step, or check what it says.']);
  });

  it('puts first the files already checking the first system', () => {
    const file = then.walk([['operation', 'updatedIn'], ['occurrence', 'present'], ['system', 'orderDb'], ['part', 'tables.order'], ['more1', 'done']]).current;

    expect(file?.kind === 'choice' && file.sections[0]?.label).toBe('Already used for orderDb');
    expect(optionIds(file)[0]).toBe('steps/state.steps.ts');
  });
});

describe('creating a Then on what a system declares', () => {
  const shop: FixtureFile[] = [
    ...SOURCES,
    {
      path: 'semantics/shop.ts',
      text: `
        import { Systems, table } from '@semantic-cucumber/system';
        export const shopDb = Systems.SqlDatabase.create({ name: 'db:shop', tables: { orders: table('orders', { key: 'id' }), carts: table('carts', { key: 'id' }) } });
      `,
    },
    { path: 'steps/shop.steps.ts', text: `import { Then } from '@semantic-cucumber/cucumber';\nThen.Fact('an order is cancelled').updatedIn(shopDb.tables.orders, (updated) => updated);` },
  ];
  const { wizard: then } = thenOn(shop, 'an order is placed');

  it('offers every table the system declares to a table verb, those already checked first, and not the whole system', () => {
    const part = then.walk([['operation', 'createdIn'], ['occurrence', 'present'], ['system', 'shopDb']]).current;

    expect(part).toMatchObject({ id: 'part', question: 'Which part of shopDb?' });
    expect(optionIds(part)).toEqual(['tables.orders', 'tables.carts']);
  });

  it('keeps the whole system for a verb that may read it whole', () => {
    expect(optionIds(then.walk([['operation', 'holdsIn'], ['occurrence', 'present'], ['system', 'shopDb']]).current)).toEqual(['whole', 'tables.orders', 'tables.carts']);
  });

  it('groups the systems by kind, the kind the project uses most first', () => {
    const system = then.walk([['operation', 'holdsIn'], ['occurrence', 'present']]).current;

    expect(system?.kind === 'choice' && system.sections.map((section) => section.label)).toEqual(['SQL database', 'External API', 'Observable']);
  });
});

describe('creating a Then on a message, by what carries it', () => {
  const carriers: FixtureFile[] = [
    ...SOURCES,
    {
      path: 'semantics/carriers.ts',
      text: `
        import { pushMessage, Systems, topic } from '@semantic-cucumber/system';
        export const orderEvents = Systems.MessageBus.create({ name: 'bus:orders', topics: { placed: topic('orders.placed'), cancelled: topic('orders.cancelled') } });
        export const live = Systems.PushChannel.create({ name: 'live', messages: { mute: pushMessage('mute'), ring: pushMessage('ring') } });
        export const mailbox = Systems.Mailbox.create({ name: 'mail:outbox', operations: { confirmation: {} } });
        export const payments = Systems.ExternalApi.create({ name: 'payments', operations: { refund: {} } });
      `,
    },
  ];
  const { wizard: then } = thenOn(carriers, 'it is done');
  const partsOf = (operation: string, system: string) => optionIds(then.walk([['operation', operation], ['occurrence', 'present'], ['system', system]]).current);

  it('offers the topics of a bus, not the bus: only a topic says a message was sent', () => {
    expect(partsOf('sent', 'orderEvents')).toEqual(['topics.placed', 'topics.cancelled']);
  });

  it('offers the messages of a push channel, not the channel', () => {
    expect(partsOf('sent', 'live')).toEqual(['messages.mute', 'messages.ring']);
  });

  it('keeps the whole mailbox, and the whole external API for a call', () => {
    expect(partsOf('sent', 'mailbox')[0]).toBe('whole');
    expect(partsOf('requested', 'payments')[0]).toBe('whole');
  });

  it('keeps the whole bus for .holdsIn, which reads it by its callback', () => {
    expect(partsOf('holdsIn', 'orderEvents')[0]).toBe('whole');
  });

  describe('waits for a message, which a bus, a channel or a mail provider delivers after the answer', () => {
    const codeOf = (answers: WizardAnswers) => then.walk(answers).preview?.code ?? '';
    const sent = (system: string, part: string): WizardAnswers => [['operation', 'sent'], ['occurrence', 'present'], ['system', system], ['part', part]];

    it('as long as the documentation shows for a topic and a push, longer for a mail', () => {
      expect(codeOf(sent('orderEvents', 'topics.placed'))).toContain("orderEvents.topics.placed,\n  within('10s'),");
      expect(codeOf(sent('live', 'messages.mute'))).toContain("live.messages.mute,\n  within('10s'),");
      expect(codeOf(sent('mailbox', 'whole'))).toContain("mailbox,\n  within('15s'),");
    });

    it('reads once a call the application makes before it answers, and asks an absence how long it watches', () => {
      expect(codeOf([['operation', 'requested'], ['occurrence', 'present'], ['system', 'payments'], ['part', 'whole']])).not.toContain('within(');
      expect(codeOf([['operation', 'sent'], ['occurrence', 'absent'], ['system', 'orderEvents'], ['part', 'topics.placed'], ['budget', 'throughout'], ['duration', '2s']])).not.toContain('within(');
    });
  });
});

describe('creating a Then on a message whose carrier declares its parts out of reach', () => {
  const shared: FixtureFile = {
    path: 'semantics/shared.ts',
    text: `
      import { pushMessage, Systems, topic } from '@semantic-cucumber/system';
      const TOPICS = { placed: topic('orders.placed'), cancelled: topic('orders.cancelled') };
      const MESSAGES = { mute: pushMessage('mute') };
      export const sharedEvents = Systems.MessageBus.create({ name: 'bus:shared', topics: TOPICS });
      export const sharedLive = Systems.PushChannel.create({ name: 'push:shared', messages: MESSAGES });
    `,
  };
  const SENT_ON = (system: string): WizardAnswers => [['operation', 'sent'], ['occurrence', 'present'], ['system', system]];

  it('asks the topic by the name the code gives it, and checks that topic, never the bus', () => {
    const { wizard: then } = thenOn([...SOURCES, shared], 'it is done');
    const asked = then.walk(SENT_ON('sharedEvents')).current;
    const walk = then.walk([...SENT_ON('sharedEvents'), ['partName', 'placed'], ['more1', 'done'], ['file', 'steps/fact.steps.ts']]);

    expect(asked).toMatchObject({ id: 'partName', kind: 'text', question: 'Which topic of sharedEvents?' });
    expect(walk.preview?.code).toContain(').sent(\n  sharedEvents.topics.placed,');
  });

  it('asks the message of a push channel the same way', () => {
    const { wizard: then } = thenOn([...SOURCES, shared], 'it is done');
    const walk = then.walk([...SENT_ON('sharedLive'), ['partName', 'mute'], ['more1', 'done'], ['file', 'steps/fact.steps.ts']]);

    expect(then.walk(SENT_ON('sharedLive')).current).toMatchObject({ id: 'partName', question: 'Which message of sharedLive?' });
    expect(walk.preview?.code).toContain(').sent(\n  sharedLive.messages.mute,');
  });

  it('refuses a name the code cannot read', () => {
    const { wizard: then } = thenOn([...SOURCES, shared], 'it is done');
    then.walk(SENT_ON('sharedEvents'));

    expect(then.check('partName', 'orders.placed')).toEqual({ ok: false, message: 'Its key in the declaration, as the code reads it: placed' });
    expect(then.check('partName', 'placed')).toEqual({ ok: true });
  });

  it('offers the topics other definitions already check, and still not the bus', () => {
    const checking: FixtureFile = { path: 'steps/shared.steps.ts', text: `import { Then } from '@semantic-cucumber/cucumber';\nThen.Fact('an order is placed').sent(sharedEvents.topics.placed, (messages) => messages);` };
    const { wizard: then } = thenOn([...SOURCES, shared, checking], 'it is done');

    expect(optionIds(then.walk(SENT_ON('sharedEvents')).current)).toEqual(['topics.placed']);
  });
});

describe('creating a Then on a system the project does not declare yet', () => {
  const declaring: FixtureFile[] = [
    ...SOURCES,
    {
      path: 'semantics/declared.ts',
      text: `
        import { Systems, table } from '@semantic-cucumber/system';
        export const shopDb = Systems.SqlDatabase.create({ name: 'db:shop', tables: { orders: table('orders', { key: 'id' }) } });
        export const payments = Systems.ExternalApi.create({ name: 'payments', operations: { refund: {} } });
        export const mailbox = Systems.Mailbox.create({ name: 'mail:outbox' });
      `,
    },
    { path: 'semantics/systems/helpers.ts', text: 'export const half = (value: number) => value / 2;\n' },
  ];
  const { root, wizard: then } = thenOn(declaring, 'it is done');
  const pinnedIds = (step: WizardStep | undefined) => (step?.kind === 'choice' ? step.pinned.map((option) => option.id) : []);
  const NEW_API: WizardAnswers = [['operation', 'requested'], ['occurrence', 'present'], ['system', 'newSystem'], ['systemName1', 'billing'], ['operationName1', 'chargeCard'], ['route1', 'POST /charges'], ['reads1', 'command']];

  it('offers a new system where it asks which one a call or a table change is checked in', () => {
    expect(pinnedIds(then.walk([['operation', 'requested'], ['occurrence', 'present']]).current)).toEqual(['newSystem']);
    expect(pinnedIds(then.walk([['operation', 'createdIn'], ['occurrence', 'present']]).current)).toEqual(['newSystem']);
  });

  it('asks of a new external API what the check needs: its name, the call, its route, whether it reads', () => {
    const asked = [3, 4, 5, 6].map((answered) => then.walk(NEW_API.slice(0, answered)).current?.id);

    expect(asked).toEqual(['systemName1', 'operationName1', 'route1', 'reads1']);
  });

  it('checks the call of the API it declares, the API written in its file and imported by the steps', () => {
    const walk = then.walk([...NEW_API, ['more1', 'done'], ['file', 'steps/fact.steps.ts']]);

    expect(walk.preview?.code).toContain(').requested(\n  billing.chargeCard,');
    expect(writtenInto(walk.result?.edit, root, 'semantics/systems/billing.ts')).toContain('export const billing = Systems.ExternalApi.create({');
    expect(writtenInto(walk.result?.edit, root, 'steps/fact.steps.ts')).toContain("import { billing } from '../semantics/systems/billing';");
  });

  it('asks the kind of a new database, then checks the table it declares', () => {
    const kind = then.walk([['operation', 'createdIn'], ['occurrence', 'present'], ['system', 'newSystem']]).current;
    const walk = then.walk([['operation', 'createdIn'], ['occurrence', 'present'], ['system', 'newSystem'], ['systemKind1', 'SqlDatabase'], ['systemName1', 'invoice'], ['table1', 'invoices'], ['key1', 'id'], ['more1', 'done'], ['file', 'steps/fact.steps.ts']]);

    expect(optionIds(kind)).toEqual(['SqlDatabase', 'DocumentDatabase']);
    expect(walk.preview?.code).toMatch(/\)\.createdIn\(\n {2}\w+\.tables\.invoices,/);
  });

  describe('for a message', () => {
    const SENT: WizardAnswers = [['operation', 'sent'], ['occurrence', 'present'], ['system', 'newSystem']];
    const END: WizardAnswers = [['more1', 'done'], ['file', 'steps/fact.steps.ts']];

    it('offers a new system, then asks what carries the message', () => {
      expect(pinnedIds(then.walk(SENT.slice(0, 2)).current)).toEqual(['newSystem']);
      expect(optionIds(then.walk(SENT).current)).toEqual(['Mailbox', 'MessageBus', 'PushChannel']);
    });

    it('declares a bus with the topic the message is sent on, and checks that topic', () => {
      const walk = then.walk([...SENT, ['systemKind1', 'MessageBus'], ['systemName1', 'orderEvents'], ['topic1', 'orders.placed'], ...END]);
      const declared = writtenInto(walk.result?.edit, root, 'semantics/systems/order-events.ts');

      expect(then.walk([...SENT, ['systemKind1', 'MessageBus'], ['systemName1', 'orderEvents']]).current).toMatchObject({ id: 'topic1', kind: 'text' });
      expect(walk.preview?.code).toContain(').sent(\n  orderEvents.topics.ordersPlaced,');
      expect(declared).toContain("import { Systems, topic } from '@semantic-cucumber/system';");
      expect(declared).toContain("export const orderEvents = Systems.MessageBus.create({\n  name: 'bus:order-events',\n  topics: { ordersPlaced: topic('orders.placed') },\n});");
      expect(writtenInto(walk.result?.edit, root, 'steps/fact.steps.ts')).toContain("import { orderEvents } from '../semantics/systems/order-events';");
    });

    it('declares a push channel with the message pushed, and checks that message', () => {
      const walk = then.walk([...SENT, ['systemKind1', 'PushChannel'], ['systemName1', 'live'], ['message1', 'order-shipped'], ...END]);

      expect(walk.preview?.code).toContain(').sent(\n  live.messages.orderShipped,');
      expect(writtenInto(walk.result?.edit, root, 'semantics/systems/live.ts')).toContain("export const live = Systems.PushChannel.create({\n  name: 'push:live',\n  messages: { orderShipped: pushMessage('order-shipped') },\n});");
    });

    it('declares a mailbox with the mail sent, a command the application makes to its provider, and checks that mail', () => {
      const MAIL: WizardAnswers = [...SENT, ['systemKind1', 'Mailbox'], ['systemName1', 'outbox'], ['operationName1', 'orderConfirmed'], ['route1', 'POST /mailer/v1/messages']];
      const walk = then.walk([...MAIL, ...END]);
      const declared = writtenInto(walk.result?.edit, root, 'semantics/systems/outbox.ts');

      expect([3, 4, 5, 6].map((answered) => then.walk(MAIL.slice(0, answered)).current?.id)).toEqual(['systemKind1', 'systemName1', 'operationName1', 'route1']);
      expect(then.walk(MAIL).current?.id).toBe('more1');
      expect(walk.preview?.code).toContain(').sent(\n  outbox.orderConfirmed,');
      expect(declared).toContain('const orderConfirmed = Operation.command({');
      expect(declared).toContain("match: { method: 'POST', path: '/mailer/v1/messages' },");
      expect(declared).toContain('export const outbox = Systems.Mailbox.create({');
      expect(declared).toContain('operations: { orderConfirmed },');
    });

    it('writes a topic as a string of the code, whatever it holds', () => {
      const walk = then.walk([...SENT, ['systemKind1', 'MessageBus'], ['systemName1', 'orderEvents'], ['topic1', String.raw`it's\done`], ...END]);

      expect(writtenInto(walk.result?.edit, root, 'semantics/systems/order-events.ts')).toContain(String.raw`topics: { itSDone: topic('it\'s\\done') },`);
    });

    it('names the system as the code writes it, whatever the case it is typed in', () => {
      const walk = then.walk([...SENT, ['systemKind1', 'MessageBus'], ['systemName1', 'OrderEvents'], ['topic1', 'orders.placed'], ...END]);

      expect(walk.preview?.code).toContain(').sent(\n  orderEvents.topics.ordersPlaced,');
      expect(writtenInto(walk.result?.edit, root, 'semantics/systems/order-events.ts')).toContain('export const orderEvents = Systems.MessageBus.create({');
      expect(writtenInto(walk.result?.edit, root, 'steps/fact.steps.ts')).toContain("import { orderEvents } from '../semantics/systems/order-events';");
    });

    it('shows the declaration while the topic is asked, its key left to come', () => {
      const asking = then.walk([...SENT, ['systemKind1', 'MessageBus'], ['systemName1', 'orderEvents']]);

      expect(asking.preview?.code).toContain("topics: { …: topic('…') },");
      expect(asking.current?.kind === 'text' && asking.current.hint).not.toContain('orderDb');
    });

    it('names a mailbox, as an API, the way the code writes it', () => {
      const mail = then.walk([...SENT, ['systemKind1', 'Mailbox'], ['systemName1', 'Outbox'], ['operationName1', 'orderConfirmed'], ['route1', 'POST /mail'], ...END]);
      const call = then.walk([['operation', 'requested'], ['occurrence', 'present'], ['system', 'newSystem'], ['systemName1', 'Billing'], ['operationName1', 'chargeCard'], ['route1', 'POST /charges'], ['reads1', 'command'], ...END]);

      expect(mail.preview?.code).toContain(').sent(\n  outbox.orderConfirmed,');
      expect(writtenInto(mail.result?.edit, root, 'steps/fact.steps.ts')).toContain("import { outbox } from '../semantics/systems/outbox';");
      expect(call.preview?.code).toContain(').requested(\n  billing.chargeCard,');
      expect(writtenInto(call.result?.edit, root, 'steps/fact.steps.ts')).toContain("import { billing } from '../semantics/systems/billing';");
    });

    it('refuses a name the code would write as a system of the project, or as one declared earlier under another kind', () => {
      then.walk([['operation', 'createdIn'], ['occurrence', 'present'], ['system', 'newSystem'], ['systemKind1', 'SqlDatabase'], ['systemName1', 'invoice'], ['table1', 'invoices'], ['key1', 'id'], ['more1', 'more'], ['operation2', 'sent'], ['occurrence2', 'present'], ['system2', 'newSystem'], ['systemKind2', 'MessageBus']]);

      expect(then.check('systemName2', 'Payments')).toEqual({ ok: false, message: 'The project already has a system named Payments' });
      expect(then.check('systemName2', 'ShopDb')).toEqual({ ok: false, message: 'The project already has a system named ShopDb' });
      expect(then.check('systemName2', 'invoiceDb')).toEqual({ ok: false, message: 'The project already has a system named invoiceDb' });
      expect(then.check('systemName2', 'invoiceEvents')).toEqual({ ok: true });
    });

    it('refuses the name of a system declared earlier in the same Then, and one whose file is already there', () => {
      then.walk([...SENT, ['systemKind1', 'MessageBus'], ['systemName1', 'orderEvents'], ['topic1', 'orders.placed'], ['more1', 'more'], ['operation2', 'sent'], ['occurrence2', 'present'], ['system2', 'newSystem'], ['systemKind2', 'MessageBus']]);

      expect(then.check('systemName2', 'orderEvents')).toEqual({ ok: false, message: 'The project already has a system named orderEvents' });
      expect(then.check('systemName2', 'OrderEvents')).toEqual({ ok: false, message: 'The project already has a system named OrderEvents' });
      expect(then.check('systemName2', 'helpers')).toEqual({ ok: false, message: 'semantics/systems/helpers.ts is already there: another name' });
      expect(then.check('systemName2', 'stockEvents')).toEqual({ ok: true });
    });

    it('refuses a topic or a message no name of the code can be drawn from', () => {
      expect(then.check('topic1', '...')).toEqual({ ok: false, message: 'The name the broker gives it, starting with a letter: orders.placed' });
      expect(then.check('topic1', 'orders.placed')).toEqual({ ok: true });
      expect(then.check('message1', '42')).toEqual({ ok: false, message: 'The name the application pushes it under, starting with a letter: order-shipped' });
      expect(then.check('message1', 'order-shipped')).toEqual({ ok: true });
    });
  });

  it('offers a new database where it asks which system a state is read in: a back keeps its state in a store', () => {
    const walk = then.walk([['operation', 'holdsIn'], ['occurrence', 'present']]);

    expect(pinnedIds(walk.current)).toEqual(['newSystem']);
    expect(optionIds(then.walk([['operation', 'holdsIn'], ['occurrence', 'present'], ['system', 'newSystem']]).current)).toEqual(['SqlDatabase', 'DocumentDatabase']);
  });
});

describe('the Then verbs a project is offered', () => {
  // A front asks first what the user notices: the checks of the library by name are behind its pinned entry.
  const verbs = (sources: readonly FixtureFile[]) => {
    const wizard = thenOn(sources, 'it is done', []).wizard;
    const first = wizard.walk([]).current;
    const technical = first?.kind === 'choice' && first.pinned.some((option) => option.id === 'technical');
    return optionIds(technical ? wizard.walk([['operation', 'technical']]).current : first);
  };
  const database = { path: 'semantics/db.ts', text: `import { Systems } from '@semantic-cucumber/system';\nexport const shopDb = Systems.SqlDatabase.create({ name: 'db:shop' });` };
  const api = { path: 'semantics/api.ts', text: `import { Systems } from '@semantic-cucumber/system';\nexport const customers = Systems.ExternalApi.create({ name: 'customers', operations: {} });` };
  const mailbox = { path: 'semantics/mail.ts', text: `import { Systems } from '@semantic-cucumber/system';\nexport const mailbox = Systems.Mailbox.create({ name: 'mail:outbox' });` };
  const init = (infra: string) => ({ path: 'semantics/init.ts', text: `import { initSemantics } from '@semantic-cucumber/cucumber';\ninitSemantics({ actors: {}, infra: ${infra} });` });

  const OUTSIDE_THE_SCREEN = ['requested', 'sent', 'createdIn', 'updatedIn', 'removedFrom'];

  it('offers a call, a message and a table change whatever it declares: their system can be declared on the way', () => {
    expect(verbs([database, api, init('back({ url })')])).toEqual([...OUTSIDE_THE_SCREEN, 'holdsIn']);
    expect(verbs([mailbox, init('back({ url })')])).toEqual([...OUTSIDE_THE_SCREEN, 'holdsIn']);
  });

  it('declares on a front only what a front is wired with: an API it calls, a channel pushed to it', () => {
    const front = thenOn([api, init('front({ baseUrl }).withExternalApis(customers)')], 'it is done', []).wizard;
    const declaring = (check: string) => front.walk([['operation', 'technical'], ['check', check], ['occurrence', 'present'], ['system', 'newSystem']]).current;

    expect(declaring('sent')).toMatchObject({ id: 'systemName1', example: 'live' });
    expect(declaring('requested')).toMatchObject({ id: 'systemName1', example: 'orders' });
  });

  it('leaves, where nothing carries a message yet, a new system as the only answer', () => {
    const system = thenOn([database, init('back({ url })')], 'it is done', []).wizard.walk([['operation', 'sent'], ['occurrence', 'present']]).current;

    expect(system).toMatchObject({ id: 'system' });
    expect(optionIds(system)).toEqual([]);
    expect(system?.kind === 'choice' && system.pinned.map((option) => option.id)).toEqual(['newSystem']);
  });

  it('offers what the screen showed and a refusal of the screen on a front only', () => {
    expect(verbs([api, init('front({ baseUrl }).withExternalApis(customers).withPush(live)')])).toEqual(['AccessDenied', 'appears', 'requested', 'sent', 'holdsIn']);
    expect(verbs([api, init('back({ url })')])).not.toContain('appears');
    expect(verbs([api, init('back({ url })')])).not.toContain('AccessDenied');
  });

  it('keeps every verb an observable written by hand could serve, its family unread', () => {
    expect(verbs([{ path: 'semantics/live.ts', text: "import { JournalObservable } from '@semantic-cucumber/system';\nclass Live extends JournalObservable<string> {}\nexport const live = new Live();" }])).toEqual(['appears', 'requested', 'sent', 'createdIn', 'updatedIn', 'removedFrom', 'holdsIn']);
  });

  it('offers every verb when nothing can be read', () => {
    expect(verbs([])).toEqual(['appears', 'requested', 'sent', 'createdIn', 'updatedIn', 'removedFrom', 'holdsIn']);
  });
});

describe('an observable that declares its family', () => {
  const liveOrders = { path: 'semantics/live.ts', text: "import { JournalObservable } from '@semantic-cucumber/system';\nclass LiveOrders extends JournalObservable<string> {\n  readonly semanticFamily = 'message' as const;\n}\nexport const liveOrders = new LiveOrders();" };
  const api = { path: 'semantics/api.ts', text: `import { Systems } from '@semantic-cucumber/system';\nexport const customers = Systems.ExternalApi.create({ name: 'customers', operations: {} });` };

  it('does not offer to .holdsIn an observable that says it holds messages', () => {
    const system = thenOn([liveOrders], 'it is done', []).wizard.walk([['operation', 'holdsIn'], ['occurrence', 'present']]).current;

    expect(optionIds(system)).not.toContain('liveOrders');
  });

  it('offers to .holdsIn an observable written by hand that says no family', () => {
    const stock = { path: 'semantics/stock.ts', text: "import { JournalObservable } from '@semantic-cucumber/system';\nclass Stock extends JournalObservable<string> {}\nexport const stock = new Stock();" };
    const system = thenOn([stock], 'it is done', []).wizard.walk([['operation', 'holdsIn'], ['occurrence', 'present']]).current;

    expect(optionIds(system)).toContain('stock');
  });

  it('does not make the project one that reads the screen', () => {
    expect(optionIds(thenOn([liveOrders], 'it is done', []).wizard.walk([]).current)).not.toContain('appears');
  });

  it('appears only under the verb of its family', () => {
    const { wizard: then } = thenOn([liveOrders, api], 'it is done', []);
    const systems = (operation: string) => optionIds(then.walk([['operation', operation], ['occurrence', 'present']]).current);

    expect(systems('sent')).toEqual(['liveOrders']);
    expect(systems('requested')).toEqual(['customers']);
  });
});

describe('the phrase of a Then, for an actor its scenario presented', () => {
  it('reads the actor the step names by the name its scenario presented, so that the definition serves any actor of the type', () => {
    const { root, project } = fixtureProject([...SOURCES, FACTS], FEATURES);
    roots.push(root);
    const stepText = 'the order of Alice is renamed';
    const feature = { uri: uriOf(path.join(root, 'features/new.feature')), text: `Feature: New\n\n  Scenario: Composed\n    Given Alice is a customer\n    Then ${stepText}\n`, line: 4 };
    const then = definitionWizard(project, { keyword: 'Then', stepText, introduced: new Map([['Alice', 'customer']]), withDocString: false, feature }, translate);

    expect(then.walk([['operation', 'updatedIn'], ['occurrence', 'present'], ['system', 'orderDb'], ['part', 'tables.order']]).preview?.code).toContain("'the order of {customer} is renamed'");
  });
});
