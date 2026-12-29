import { describe, expect, it } from 'vitest';
import { samplesViewOf } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/payload/payload-view';
import { declaredSystemsOf } from '../../../../../../../../../src/model/judgements/project/coverage/declared-systems';
import { boxStageOf, checkingStepStatusesOf, failedSystemKeysOf, familyOfSystemName, tileHeadingOf, type BoxContext, type BoxRun, type BoxScenario } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/box-stage';

const systems = [
  { name: 'bus:orders', family: 'event' },
  { name: 'push:client', family: 'push' },
  { name: 'customers', family: 'partner' },
  { name: 'customers:directory', family: 'partner' },
  { name: 'ledger' },
];

const apis = [
  { system: 'customers:directory', backend: 'customers', view: 'directory', endpoints: [{ key: 'customers:directory:getCustomer', operation: 'Get a user', description: 'Reads a user' }] },
  { system: 'carrier:api', view: 'carrier' },
];

const context: BoxContext = { systems, apis, actorKinds: { customer: 'human', billing: 'service' }, front: false, executed: true, draftRequests: {}, headed: true };

const places: BoxScenario = {
  key: 'place:3',
  label: '[orders]: places an order',
  actions: ['Place an order'],
  actors: ['customer', 'auditor'],
  startedBy: { actors: ['customer', 'auditor'] },
  events: [],
  inputs: [
    { system: 'customers:directory', family: 'partner', ops: ['getCustomer', 'listRoles'] },
    { system: 'carrier:api', family: 'partner', ops: ['track'] },
    { system: 'payments:api', family: 'partner', ops: ['charge'], downOps: ['charge'] },
    { system: 'db:stock', family: 'database', ops: ['select'] },
  ],
  effects: [
    { system: 'mail:outbox', family: 'mail', label: 'Mail', op: 'send' },
    { system: 'bus:orders', family: 'event', label: 'Event' },
    { system: 'push:client', family: 'push', label: 'Real-time push' },
    { system: 'db:orders', family: 'database', label: 'Database', key: 'db:orders.order' },
  ],
  stateChanges: [{ system: 'cache:sessions', family: 'cache', label: 'Cache' }],
  absences: [
    { system: 'mail:audit', family: 'mail', label: 'Mail' },
    { system: 'db:archive', family: 'database', label: 'Database' },
  ],
  outcomes: ['201', '302', '500'],
  failures: [
    { system: 'payments:api', family: 'partner', outage: 'missed' },
    { system: 'sms:sender', family: 'partner' },
  ],
  gherkin: [
    { text: 'Given the user Alice exists', role: 'context', semantic: true, systems: [{ key: 'customers:directory:getCustomer' }] },
    { text: 'When Alice places an order', role: 'action', semantic: true, systems: [] },
    { text: 'Then a confirmation is mailed', role: 'outcome', semantic: true, systems: [{ key: 'mail:outbox' }] },
    { text: 'And the audit mail is not sent', role: 'outcome', semantic: false, systems: [{ key: 'mail:audit' }] },
  ],
};

const run: BoxRun = {
  status: 'failed',
  steps: [
    { text: 'Given the user Alice exists', status: 'passed' },
    { text: 'When Alice places an order', status: 'passed' },
    { text: 'Then a confirmation is mailed', status: 'failed' },
    { text: 'And the audit mail is not sent', status: 'skipped' },
  ],
  consumedQueries: [
    { system: 'customers:directory:getCustomer', samples: ['{"method":"GET","url":"/users/alice","responseStatus":200}'] },
    { system: 'rates:api:getRate', kind: 'query', samples: ['rate'] },
    { system: 'billing:api:charge', kind: 'command' },
  ],
  seededStates: [
    { system: 'db:stock.item', samples: ['stock'] },
    { system: 'db:catalog.product', samples: ['product'] },
  ],
  observedEffects: [
    { system: 'kafka:orders', samples: ['{"type":"OrderPlaced"}'] },
    { system: 'push:client:stockLevelsUpdated', samples: ['levels'] },
    { system: 'push:client:orderPlaced', samples: ['placed'] },
    { system: 'db:orders.order', systemKey: 'db:orders.order', samples: ['row'] },
  ],
  silentEffects: [
    { system: 'carrier:api:book', samples: ['{"method":"POST","url":"/pickups","responseStatus":503}'] },
    { system: 'bus:orders.shipped', samples: ['not json', '{"type":"OrderShipped"}'] },
    { system: 'db:audit', samples: ['audit'] },
  ],
  otherReactions: [{ system: 'ledger:entries', samples: ['entry'] }],
  undeclaredTables: [{ database: 'db:orders', table: 'outbox' }],
  receivedEvents: [],
  requests: [{ method: 'POST', path: '/orders' }],
};

describe('the family and the heading of a tile', () => {
  it('reads the family of a system from the declared ones, else from its name', () => {
    expect(
      [
        'bus:orders',
        'bus:orders.created',
        'customers:directory:getCustomer',
        'push:client:stock',
        'ws:prices',
        'mail:outbox',
        'db:orders.order',
        'bus:other',
        'cache:sessions',
        'dom:/orders::#list',
        'OrderPublisher',
        'stock-events',
        'kafka:orders',
        'ledger → entries',
        'payments:api',
      ].map((name) => familyOfSystemName(name, systems)),
    ).toEqual(['event', 'event', 'partner', 'push', 'push', 'mail', 'database', 'event', 'cache', 'ui', 'event', 'event', 'partner', 'partner', 'partner']);
  });

  // The name of a system is free: `storage:` is only what the template writes, and nothing in a name tells a storage.
  it('reads the family a system that keeps a state declares, whatever its name, rather than take it for an external API', () => {
    const declared = declaredSystemsOf({ systems: [{ name: 'orders', family: 'partner' }], stateSystems: [{ name: 'storage:shop', family: 'storage' }, { name: 'tab', family: 'storage' }] });

    expect(['storage:shop.cart', 'tab.recentlyViewed', 'orders:placeOrder'].map((name) => familyOfSystemName(name, declared))).toEqual(['storage', 'storage', 'partner']);
    expect(familyOfSystemName('storage:shop.cart', declaredSystemsOf({ systems: [{ name: 'orders', family: 'partner' }] }))).toBe('partner');
  });

  it('titles a tile by its API backend, else by its name without its family', () => {
    expect(
      [
        'customers:directory',
        'customers:directory:getCustomer',
        'carrier:api',
        'db:orders.order',
        'dom:/orders::#list .row',
        'dom:/home',
        'mail:outbox / mail:outbox.orderShare',
        'kafka:orders',
        'push:client',
      ].map((name) => tileHeadingOf(name, apis)),
    ).toEqual([
      { backend: 'customers', sub: 'directory' },
      { backend: 'customers', sub: 'directory', operation: 'Get a user', description: 'Reads a user' },
      { title: 'carrier:api', sub: '' },
      { title: 'orders', sub: 'order' },
      { title: '#list ', sub: 'row' },
      { title: '/home', sub: '' },
      { title: 'outbox', sub: 'orderShare' },
      { title: 'orders', sub: '' },
      { title: 'push:client', sub: '' },
    ]);
  });
});

describe('where the scenario broke', () => {
  it('names the systems of its failing steps', () => {
    expect([
      failedSystemKeysOf(places, run),
      failedSystemKeysOf(places, { status: 'passed' }),
      failedSystemKeysOf(places, { status: 'failed' }),
      failedSystemKeysOf(places, undefined),
      failedSystemKeysOf(places, {
        status: 'failed',
        steps: [
          { text: 'Then a confirmation is mailed', status: 'passed' },
          { text: 'And the audit mail is not sent', status: 'failed' },
        ],
      }),
    ]).toEqual([['mail:outbox'], [], [], [], ['mail:audit']]);
  });
});

describe('the steps that check a system', () => {
  const hides: BoxScenario = {
    ...places,
    gherkin: [
      { text: 'When Alice hides the order', role: 'action', semantic: true, systems: [] },
      { text: 'Then the order is no longer in the list', role: 'outcome', semantic: true, systems: [{ key: 'dom:/orders::orders' }] },
      { text: 'And the order is archived', role: 'outcome', semantic: true, systems: [{ key: 'db:orders' }] },
    ],
  };
  const hidesRun: BoxRun = {
    ...run,
    steps: [
      { text: 'When Alice hides the order', status: 'passed' },
      { text: 'Then the order is no longer in the list', status: 'passed' },
      { text: 'And the order is archived', status: 'failed' },
    ],
  };

  it('counts a check of the system under its family, never an element of a page named like it', () => {
    expect(checkingStepStatusesOf(hides, hidesRun, 'orders', undefined)).toEqual(['failed']);
  });
});

describe('the stage of the Box', () => {
  it('says an input a reaction called, that no Then after the event checks, of unverified origin, as the sheet of its use case does', () => {
    const heard = { ...places, inputs: places.inputs.map((input) => ({ ...input, unverifiedOrigin: true as const })) };

    expect(boxStageOf(heard, run, context).inputs[0]).toMatchObject({ system: 'customers:directory', label: { key: 'box.calledDuringTheEvent', params: { operations: 'getCustomer · listRoles' } }, state: 'otherReaction', payloads: [run.consumedQueries![0]] });
  });

  it('draws its inputs: each dependency with what the run read, then the states seeded and the queries read apart', () => {
    expect(boxStageOf(places, run, context).inputs).toEqual([
      {
        kind: 'tile',
        family: 'partner',
        system: 'customers:directory',
        heading: { backend: 'customers', sub: 'directory' },
        label: { text: 'getCustomer · listRoles' },
        state: 'plain',
        payloads: [run.consumedQueries![0]],
      },
      { kind: 'tile', family: 'partner', system: 'carrier:api', heading: { title: 'carrier:api', sub: '' }, label: { key: 'box.unconsumed' }, state: 'notProduced', payloads: [] },
      { kind: 'tile', family: 'partner', system: 'payments:api', heading: { title: 'payments:api', sub: '' }, label: { key: 'box.downNeverMet' }, state: 'down', payloads: [] },
      { kind: 'tile', family: 'database', system: 'db:stock', heading: { title: 'stock', sub: '' }, label: { text: 'select' }, state: 'plain', payloads: [run.seededStates![0]] },
      {
        kind: 'tile',
        family: 'database',
        system: 'db:catalog.product',
        heading: { title: 'catalog', sub: 'product' },
        label: { key: 'box.seededGiven' },
        state: 'seeded',
        payloads: [run.seededStates![1]],
      },
      {
        kind: 'tile',
        family: 'partner',
        system: 'rates:api:getRate',
        heading: { title: 'rates:api:getRate', sub: '' },
        label: { key: 'box.queryRead' },
        state: 'read',
        payloads: [run.consumedQueries![1]],
      },
    ]);
  });

  it('draws its outputs in their order, each with its payloads and its state', () => {
    expect(boxStageOf(places, run, context).outputs).toEqual([
      { kind: 'tile', family: 'mail', system: 'mail:outbox', heading: { title: 'outbox', sub: '' }, label: { key: 'box.expectedNotProduced' }, state: 'failed', payloads: [] },
      {
        kind: 'tile',
        family: 'event',
        system: 'bus:orders',
        heading: { title: 'orders', sub: '' },
        label: { systemLabel: 'Event' },
        state: 'plain',
        payloads: [run.observedEffects![0]],
      },
      {
        kind: 'tile',
        family: 'push',
        system: 'push:client',
        heading: { title: 'stockLevelsUpdated, orderPlaced', sub: 'push:client' },
        label: { systemLabel: 'Real-time push' },
        state: 'plain',
        payloads: [run.observedEffects![1], run.observedEffects![2]],
      },
      {
        kind: 'tile',
        family: 'database',
        system: 'db:orders',
        heading: { title: 'orders', sub: '' },
        label: { systemLabel: 'Database' },
        state: 'plain',
        payloads: [run.observedEffects![3]],
        key: 'db:orders.order',
      },
      { kind: 'tile', family: 'cache', system: 'cache:sessions', heading: { title: 'sessions', sub: '' }, label: { key: 'box.notProduced' }, state: 'notProduced', payloads: [] },
      { kind: 'tile', family: 'partner', system: 'sms:sender', heading: { title: 'sms:sender', sub: '' }, label: { key: 'box.down' }, state: 'down', payloads: [] },
      {
        kind: 'tile',
        family: 'partner',
        system: 'carrier:api:book',
        heading: { title: 'carrier:api:book', sub: '' },
        label: { key: 'box.observed' },
        state: 'observed',
        payloads: [run.silentEffects![0]],
      },
      {
        kind: 'tile',
        family: 'event',
        system: 'bus:orders.shipped',
        heading: { title: 'OrderShipped', sub: 'orders' },
        label: { key: 'box.observed' },
        state: 'observed',
        payloads: [run.silentEffects![1]],
      },
      {
        kind: 'tile',
        family: 'database',
        system: 'db:audit',
        heading: { title: 'audit', sub: '' },
        label: { key: 'box.observed' },
        state: 'observed',
        payloads: [run.silentEffects![2]],
      },
      { kind: 'absence', family: 'mail', system: 'mail:audit', heading: { title: 'audit', sub: '' }, label: 'Mail', check: 'unplayed' },
      { kind: 'absence', family: 'database', system: 'db:archive', heading: { title: 'archive', sub: '' }, label: 'Database', check: 'unplayed' },
      {
        kind: 'tile',
        family: 'partner',
        system: 'ledger:entries',
        heading: { title: 'ledger:entries', sub: '' },
        label: { key: 'box.otherReaction' },
        state: 'otherReaction',
        payloads: [run.otherReactions![0]],
      },
      {
        kind: 'tile',
        family: 'database',
        system: 'outbox',
        heading: { title: 'outbox', sub: 'db:orders' },
        label: { key: 'box.undeclaredTable' },
        state: 'undeclared',
        payloads: [],
      },
    ]);
  });

  it('draws its trigger, its core and its codes', () => {
    const stage = boxStageOf(places, run, context);
    expect({ trigger: stage.trigger, core: stage.core, outcomes: stage.outcomes, eventTriggered: stage.eventTriggered }).toEqual({
      trigger: { actors: [{ name: 'customer', kind: 'human' }, { name: 'auditor' }] },
      core: { kind: 'useCase', name: { text: 'Place an order' }, sub: { route: 'POST /orders' }, drafts: 1 },
      outcomes: [
        { code: '201', tone: 'ok' },
        { code: '302', tone: 'neutral' },
        { code: '500', tone: 'caution' },
      ],
      eventTriggered: false,
    });
  });

  it('keeps the code the act got when the scenario expected another, and nothing when it got one it expected', () => {
    const failed = boxStageOf(places, { ...run, status: 'failed', response: { expected: ['201'], received: '404', unexpected: true } }, context);
    const passed = boxStageOf(places, { ...run, response: { expected: ['201'], received: '201', unexpected: false } }, context);

    expect([failed.unexpected, passed.unexpected]).toEqual([{ expected: ['201'], received: '404' }, undefined]);
    expect([failed.unanswered, passed.unanswered]).toEqual([undefined, undefined]);
  });

  it('keeps the codes expected apart when no answer was recorded', () => {
    const stage = boxStageOf(places, { ...run, status: 'failed', response: { expected: ['201'], unexpected: false } }, context);

    expect([stage.unanswered, stage.unexpected]).toEqual([{ expected: ['201'] }, undefined]);
  });

  it('puts behind the code the request the act sent and the body it got back, as the dialog of a payload reads them', () => {
    const answer = { method: 'POST', path: '/v1/orders', request: '{"sku":"mug"}', served: { kind: 'json' as const, text: '{\n  "id": "o-7"\n}' } };
    const stage = boxStageOf(places, { ...run, response: { expected: ['201'], received: '201', unexpected: false, answer } }, context);

    expect(samplesViewOf(stage.answer?.[0]?.samples)).toEqual({
      kind: 'samples',
      items: [{ kind: 'request', method: 'POST', url: '/v1/orders', status: { code: '201', tone: 'ok' }, body: '{\n  "sku": "mug"\n}', response: '{\n  "id": "o-7"\n}' }],
    });
  });

  it('puts nothing behind the code when the run did not tie the act to its request', () => {
    expect(boxStageOf(places, { ...run, response: { expected: ['201'], received: '201', unexpected: false } }, context).answer).toBeUndefined();
  });

  it('judges nothing produced without a run', () => {
    const stage = boxStageOf(places, undefined, { ...context, executed: false });
    expect({
      inputs: stage.inputs.map((tile) => [tile.system, tile.label, tile.state]),
      outputs: stage.outputs.map((tile) => [tile.system, tile.kind === 'tile' ? tile.state : tile.check]),
    }).toEqual({
      inputs: [
        ['customers:directory', { text: 'getCustomer · listRoles' }, 'plain'],
        ['carrier:api', { text: 'track' }, 'plain'],
        ['payments:api', { key: 'box.downNeverMet' }, 'down'],
        ['db:stock', { text: 'select' }, 'plain'],
      ],
      outputs: [
        ['mail:outbox', 'plain'],
        ['bus:orders', 'plain'],
        ['push:client', 'plain'],
        ['db:orders', 'plain'],
        ['cache:sessions', 'plain'],
        ['sms:sender', 'down'],
        ['mail:audit', 'unplayed'],
        ['db:archive', 'unplayed'],
      ],
    });
  });

  // The customer is named by a Given, or opened the page: no one plays, the event starts the scenario.
  it('takes the event received as the trigger of a scenario no actor plays, whoever it names', () => {
    const mails: BoxScenario = { ...places, actors: ['customer'], startedBy: { event: 'OrderConfirmed' }, events: ['OrderConfirmed'], actions: ['Mail the confirmation'], outcomes: [] };
    const received: BoxRun = { ...run, receivedEvents: [{ id: 'OrderConfirmed', samples: ['{"type":"OrderConfirmed"}'] }] };
    const stage = boxStageOf(mails, received, context);
    expect({ trigger: stage.trigger, core: stage.core, eventTriggered: stage.eventTriggered, outcomes: stage.outcomes, last: stage.outputs[stage.outputs.length - 1] }).toEqual({
      trigger: { event: 'OrderConfirmed', payloads: [{ system: 'OrderConfirmed', summary: { key: 'box.messageReceived' }, samples: ['{"type":"OrderConfirmed"}'] }] },
      core: { kind: 'useCase', name: { text: 'Mail the confirmation' }, sub: { route: 'POST /orders' }, drafts: 1 },
      eventTriggered: true,
      outcomes: [],
      last: {
        kind: 'tile',
        family: 'database',
        system: 'outbox',
        heading: { title: 'outbox', sub: 'db:orders' },
        label: { key: 'box.undeclaredTable' },
        state: 'undeclaredOther',
        payloads: [],
      },
    });
  });

  it('takes a draft by the requests its When sent, else by an unknown actor', () => {
    const draft: BoxScenario = { ...places, actors: [], startedBy: undefined, events: [], actions: [] };
    expect([
      boxStageOf(draft, run, {
        ...context,
        draftRequests: {
          'place:3': [
            { method: 'POST', path: '/orders', useCase: 'Place an order' },
            { method: 'GET', path: '/orders' },
          ],
        },
      }).trigger,
      boxStageOf(draft, run, context).trigger,
    ]).toEqual([
      {
        requests: [
          { method: 'POST', path: '/orders', useCase: 'Place an order' },
          { method: 'GET', path: '/orders' },
        ],
      },
      { unknownActor: true },
    ]);
  });

  it('makes a scenario without a trigger its own core, its journey under it', () => {
    const browses: BoxScenario = { ...places, label: 'browses the catalog', actors: [], startedBy: undefined, events: [], actions: [], journey: ['/', '/catalog'] };
    expect(boxStageOf(browses, run, { ...context, headed: false }).core).toEqual({
      kind: 'scenario',
      name: { scenario: 'browses the catalog' },
      sub: { journey: ['/', '/catalog'] },
      drafts: 1,
    });
  });

  it('names the scenario under the core of a Box shown without the explorer, when it has neither journey nor route', () => {
    expect(boxStageOf(places, { ...run, requests: [] }, { ...context, headed: false }).core).toEqual({
      kind: 'useCase',
      name: { text: 'Place an order' },
      sub: { scenario: 'places an order' },
      drafts: 1,
    });
  });

  it('says a push on a front was sent by the page', () => {
    const tile = boxStageOf(places, run, { ...context, front: true }).outputs.find((each) => each.system === 'push:client');
    expect(tile && tile.kind === 'tile' ? tile.label : tile).toEqual({ key: 'box.sentByPage' });
  });
});

describe('an output a state check read on screen', () => {
  const shows = { ...places, stateChanges: [{ system: 'dom:account::addresses', family: 'ui', label: 'Addresses' }] };
  const read = { system: 'dom:account::addresses', change: { count: 0, kind: 'entries' as const }, samples: [] };

  it('is produced, and shows what the check read, though it changed nothing', () => {
    const tile = boxStageOf(shows, { ...run, screenReads: [read] }, context).outputs.find((each) => each.system === 'dom:account::addresses');
    expect(tile && tile.kind === 'tile' ? [tile.state, tile.payloads] : tile).toEqual(['plain', [read]]);
  });

  it('is not produced when no check read it', () => {
    const tile = boxStageOf(shows, run, context).outputs.find((each) => each.system === 'dom:account::addresses');
    expect(tile && tile.kind === 'tile' ? tile.state : tile).toBe('notProduced');
  });
});

describe('the stage of another service, zoomed into this one', () => {
  it('draws it without failing step, push heading nor other reactions, its name under its core', () => {
    const stage = boxStageOf(places, run, { ...context, inline: true });
    expect({
      outputs: stage.outputs.map((tile) => [tile.system, tile.kind === 'tile' ? tile.state : tile.check]),
      push: stage.outputs.find((each) => each.system === 'push:client'),
      core: stage.core,
    }).toEqual({
      outputs: [
        ['mail:outbox', 'notProduced'],
        ['bus:orders', 'plain'],
        ['push:client', 'plain'],
        ['db:orders', 'plain'],
        ['cache:sessions', 'notProduced'],
        ['sms:sender', 'down'],
        ['carrier:api:book', 'observed'],
        ['bus:orders.shipped', 'observed'],
        ['db:audit', 'observed'],
        ['mail:audit', 'unplayed'],
        ['db:archive', 'unplayed'],
        ['outbox', 'undeclared'],
      ],
      push: {
        kind: 'tile',
        family: 'push',
        system: 'push:client',
        heading: { title: 'push:client', sub: '' },
        label: { systemLabel: 'Real-time push' },
        state: 'plain',
        payloads: [run.observedEffects![1], run.observedEffects![2]],
      },
      core: { kind: 'inline', name: { text: 'Place an order' }, sub: { scenario: 'places an order' }, drafts: 1 },
    });
  });
});

describe('the stage of the Box, against what the run saw', () => {
  const mailing: BoxScenario = {
    actions: ['Confirm an order'],
    actors: ['customer'],
    startedBy: { actors: ['customer'] },
    inputs: [],
    effects: [{ system: 'mail:outbox', family: 'mail', label: 'Mail' }],
    absences: [{ system: 'sms:sender', family: 'partner', label: 'SMS' }],
    outcomes: ['200'],
    failures: [],
    gherkin: [
      { text: 'When the customer confirms', role: 'action', semantic: true, systems: [] },
      { text: 'Then no SMS is sent', role: 'outcome', semantic: true, systems: [{ key: 'sms:sender' }] },
    ],
  };
  const failingTheAbsence: BoxRun = {
    status: 'failed',
    steps: [
      { text: 'When the customer confirms', status: 'passed' },
      { text: 'Then no SMS is sent', status: 'failed' },
    ],
  };
  const absenceOf = (stage: ReturnType<typeof boxStageOf>) => stage.outputs.find((tile) => tile.system === 'sms:sender');

  it('says unverified what a scenario that passed left with no phrase checking it', () => {
    const stage = boxStageOf(mailing, { status: 'passed', silentEffects: [{ system: 'db:audit', samples: ['row'] }] }, context);

    expect(stage.outputs.find((tile) => tile.system === 'db:audit')).toMatchObject({ kind: 'tile', label: { key: 'box.observedNotAsserted' }, state: 'unasserted' });
  });

  it('says only observed what a scenario that did not pass left: it stopped before the phrase that would have checked it', () => {
    const stage = boxStageOf(mailing, { ...failingTheAbsence, silentEffects: [{ system: 'db:audit', samples: ['row'] }] }, context);

    expect(stage.outputs.find((tile) => tile.system === 'db:audit')).toMatchObject({ kind: 'tile', label: { key: 'box.observed' }, state: 'observed' });
  });

  it('counts an expected output produced and unverified when the run saw it only among the effects no phrase checked, and draws it once', () => {
    const stage = boxStageOf(mailing, { status: 'passed', silentEffects: [{ system: 'mail:outbox', samples: ['mail'] }] }, context);

    expect(stage.outputs.filter((tile) => tile.system === 'mail:outbox')).toEqual([expect.objectContaining({ kind: 'tile', label: { key: 'box.observedNotAsserted' }, state: 'unasserted' })]);
  });

  describe('an expected call to an operation, made and checked by no step', () => {
    const reserving: BoxScenario = { ...mailing, effects: [{ system: 'inventory:reservations', family: 'partner', label: 'Reserve the stock of an order', op: 'reserveStock' }] };
    const call = { system: 'inventory:reservations → reserveStock', systemName: 'inventory:reservations:reserveStock', systemKey: 'inventory:reservations', samples: ['{"method":"POST","url":"/reservations"}'] };
    const tilesOfInventory = (run: BoxRun) => boxStageOf(reserving, run, context).outputs.filter((tile) => tile.system.startsWith('inventory:reservations'));

    it('is one tile, produced and not checked, in a scenario that passed', () => {
      expect(tilesOfInventory({ status: 'passed', silentEffects: [call] })).toEqual([
        expect.objectContaining({ system: 'inventory:reservations', label: { key: 'box.observedNotAsserted' }, state: 'unasserted', payloads: [call] }),
      ]);
    });

    it('is one tile, produced and only observed, in a scenario that stopped before its checks', () => {
      expect(tilesOfInventory({ ...failingTheAbsence, silentEffects: [call] })).toEqual([
        expect.objectContaining({ system: 'inventory:reservations', label: { key: 'box.observed' }, state: 'observed', payloads: [call] }),
      ]);
    });
  });

  it('keeps on its own tile, unverified, a push no step checked on another channel than the one expected', () => {
    const pushing: BoxScenario = { ...mailing, effects: [{ system: 'push:client', family: 'push', label: 'Real-time push' }] };
    const elsewhere = { system: 'push:admin:stockLow', samples: ['low'] };
    const stage = boxStageOf(pushing, { status: 'passed', silentEffects: [elsewhere] }, context);

    expect(stage.outputs.find((tile) => tile.system === 'push:admin:stockLow')).toMatchObject({ kind: 'tile', state: 'unasserted', payloads: [elsewhere] });
    expect(stage.outputs.find((tile) => tile.system === 'push:client')).toMatchObject({ kind: 'tile', state: 'notProduced' });
  });

  describe('an expected write to a table, made and checked by no step', () => {
    const recording: BoxScenario = { ...mailing, effects: [], stateChanges: [{ system: 'db:orders', family: 'database', label: 'order', key: 'db:orders.order' }] };
    const row = { system: 'db:orders / db:orders.order / db:orders.order.created', systemName: 'db:orders.order.created', systemKey: 'db:orders', samples: ['{"id":1}'] };
    const tilesOfOrders = (run: BoxRun) => boxStageOf(recording, run, context).outputs.filter((tile) => tile.system.startsWith('db:orders'));

    it('is one tile, produced and not checked, the row read under the table it is a leaf of', () => {
      expect(tilesOfOrders({ status: 'passed', silentEffects: [row] })).toEqual([
        expect.objectContaining({ system: 'db:orders', label: { key: 'box.observedNotAsserted' }, state: 'unasserted', payloads: [row] }),
      ]);
    });

    it('is not a write to another table whose name starts the same', () => {
      const lines = { ...row, system: 'db:orders / db:orders.orderLines', systemName: 'db:orders.orderLines' };

      expect(tilesOfOrders({ status: 'passed', silentEffects: [lines] }).map((tile) => tile.system)).toEqual(['db:orders', 'db:orders / db:orders.orderLines']);
    });
  });

  // A scenario not migrated yet plays former steps whose checks the run cannot see: what moved is the When's, its check unknown.
  it('draws a change the run saw while the scenario is not migrated yet as an output of its When, whose check is unknown', () => {
    const notMigrated: BoxRun = { status: 'passed', effectsWhileNotMigrated: [{ system: 'db:orders.order', systemKey: 'db:orders.order', samples: ['row'] }] };

    expect(boxStageOf(mailing, notMigrated, context).outputs.find((tile) => tile.system === 'db:orders.order')).toEqual({
      kind: 'tile',
      family: 'database',
      system: 'db:orders.order',
      heading: { title: 'orders', sub: 'order' },
      label: { key: 'box.observedNotMigrated' },
      state: 'notMigrated',
      payloads: [notMigrated.effectsWhileNotMigrated![0]],
    });
  });

  it('counts an expected output produced when the run saw it while the scenario is not migrated yet, and draws it once', () => {
    const stage = boxStageOf(mailing, { status: 'passed', effectsWhileNotMigrated: [{ system: 'mail:outbox', samples: ['mail'] }] }, context);

    expect(stage.outputs.filter((tile) => tile.system === 'mail:outbox')).toEqual([expect.objectContaining({ kind: 'tile', state: 'plain' })]);
  });

  // Two writes to one database are two tiles of the same system: the key of each tells which table a step lights.
  it('keeps on an expected output the key of the table it writes', () => {
    const removals: BoxScenario = {
      ...mailing,
      effects: [],
      stateChanges: [
        { system: 'db:orders', family: 'database', label: 'lines.removed', key: 'db:orders.lines.removed' },
        { system: 'db:orders', family: 'database', label: 'order.removed', key: 'db:orders.order.removed' },
      ],
    };

    expect(boxStageOf(removals, { status: 'passed' }, context).outputs.filter((tile) => tile.system === 'db:orders').map((tile) => 'key' in tile && tile.key)).toEqual([
      'db:orders.lines.removed',
      'db:orders.order.removed',
    ]);
  });

  it('heads the absence of a page element with the element it names, not with the route and selector that identify it', () => {
    const screenAbsence = { ...mailing, absences: [{ system: 'dom:/orders/:orderId::cancelDialog', family: 'screen', label: 'Cancel dialog' }] };
    const absence = boxStageOf(screenAbsence, { status: 'passed' }, context).outputs.find((tile) => tile.kind === 'absence');

    expect(absence).toMatchObject({ heading: { title: 'cancelDialog', sub: '' } });
  });

  it('breaks an absence whose step failed, and only that one', () => {
    expect(absenceOf(boxStageOf(mailing, failingTheAbsence, context))).toMatchObject({ kind: 'absence', check: 'broken' });
    expect(absenceOf(boxStageOf(mailing, { status: 'passed' }, context))).toMatchObject({ kind: 'absence', check: 'verified' });
  });

  it('breaks no absence in the Box of another service, whose steps are not this run, nor says it verified when that scenario failed', () => {
    expect(absenceOf(boxStageOf(mailing, failingTheAbsence, { ...context, inline: true }))).toMatchObject({ kind: 'absence', check: 'unplayed' });
    expect(absenceOf(boxStageOf(mailing, { status: 'passed' }, { ...context, inline: true }))).toMatchObject({ kind: 'absence', check: 'verified' });
  });

  it('leaves a scenario with an actor triggered by it, even when it also receives an event: an arrow goes back to its caller', () => {
    const stage = boxStageOf({ ...mailing, events: ['OrderPlaced'] }, { status: 'passed' }, context);

    expect(stage.eventTriggered).toBe(false);
  });
});

describe('a command whose answer the scenario stubs', () => {
  const reserved = '{"method":"POST","url":"/reservations","responseStatus":200,"responseBody":{"outcome":"SHORTAGE"}}';
  const ordering = (inputs: BoxScenario['inputs'], failures: BoxScenario['failures'] = []): BoxScenario => ({
    key: 'order:9',
    label: 'The stock is short',
    actions: ['Place an order'],
    actors: ['customer'],
    startedBy: { actors: ['customer'] },
    events: [],
    inputs,
    effects: [
      { system: 'inventory:reservations', family: 'partner', label: 'Reserve the stock of an order', op: 'reserveStock' },
      { system: 'mail:outbox', family: 'mail', label: 'Mail', op: 'send' },
    ],
    outcomes: ['201'],
    failures,
  });
  const catalog = { system: 'catalog:products', family: 'partner', ops: ['Read a product'], kinds: { 'Read a product': 'query' } } as const;
  const reservation = { system: 'inventory:reservations', family: 'partner', ops: ['Reserve the stock of an order'], kinds: { 'Reserve the stock of an order': 'command' } } as const;
  const answered: BoxRun = {
    status: 'passed',
    consumedQueries: [{ system: 'catalog:products:readProduct', samples: ['{"responseStatus":200}'] }],
    observedEffects: [{ system: 'inventory:reservations:reserveStock', systemKey: 'inventory:reservations', samples: [reserved] }],
  };
  const sample = answered.observedEffects![0]!;

  it('leaves the inputs, its answer coming back from its output to the use case', () => {
    const stage = boxStageOf(ordering([catalog, reservation]), answered, context);

    expect(stage.inputs.map((tile) => tile.system)).toEqual(['catalog:products']);
    expect(stage.returns).toEqual([{ system: 'inventory:reservations', status: 200, down: false, payloads: [sample] }]);
  });

  it('leaves its system among the inputs with its queries alone, when the scenario reads it too', () => {
    const both = { ...reservation, ops: ['Read the stock', 'Reserve the stock of an order'], kinds: { 'Read the stock': 'query', 'Reserve the stock of an order': 'command' } } as const;

    const reads: BoxRun = { ...answered, consumedQueries: [...answered.consumedQueries!, { system: 'inventory:reservations:readStock', samples: ['{"responseStatus":200}'] }] };

    const stage = boxStageOf(ordering([catalog, both]), reads, context);

    expect(stage.inputs.find((tile) => tile.system === 'inventory:reservations')?.label).toEqual({ text: 'Read the stock' });
    expect(stage.returns.map((back) => back.system)).toEqual(['inventory:reservations']);
  });

  // The answer comes back from the output: with no output to leave from, the command stays where it was read.
  it('stays among the inputs when no output of the scenario shows it', () => {
    const scenario = { ...ordering([catalog, reservation]), effects: [] };

    const stage = boxStageOf(scenario, answered, context);

    expect(stage.inputs.map((tile) => tile.system)).toEqual(['catalog:products', 'inventory:reservations']);
    expect(stage.returns).toEqual([]);
  });

  it('comes back put down when the scenario puts the external API down, with what the run saw of it', () => {
    const unavailable = '{"method":"POST","url":"/reservations","responseStatus":503}';
    const run: BoxRun = { status: 'passed', observedEffects: [{ system: 'inventory:reservations:reserveStock', systemKey: 'inventory:reservations', samples: [unavailable] }] };

    const stage = boxStageOf(ordering([catalog], [{ system: 'inventory:reservations', family: 'partner' }]), run, context);

    expect(stage.returns).toEqual([{ system: 'inventory:reservations', status: 503, down: true, payloads: [run.observedEffects![0]] }]);
  });

  // The failure stood on its input tile: once the command leaves the inputs, its output says it.
  it('puts its output down when the scenario puts the command down, its answer coming back put down', () => {
    const failing = { ...reservation, failing: true };

    const stage = boxStageOf(ordering([catalog, failing], [{ system: 'inventory:reservations', family: 'partner', outage: 'met' }]), answered, context);

    expect(stage.inputs.map((tile) => tile.system)).toEqual(['catalog:products']);
    expect(stage.outputs.find((tile) => tile.system === 'inventory:reservations')).toMatchObject({ state: 'down', label: { key: 'box.down' } });
    expect(stage.returns).toEqual([{ system: 'inventory:reservations', status: 200, down: true, payloads: [sample] }]);
  });

  // orders reads an order and cancels it: the cancellation alone fails, and the read answered.
  it('leaves an input as it answered when the only operation put down left for the outputs', () => {
    const reading = { system: 'orders', family: 'partner', ops: ['Read an order', 'Cancel an order'], kinds: { 'Read an order': 'query', 'Cancel an order': 'command' }, downOps: ['Cancel an order'], failing: true } as const;

    const cancelling = { ...ordering([reading], [{ system: 'orders', family: 'partner', outage: 'met' }]), effects: [{ system: 'orders', family: 'partner', label: 'Cancel an order', op: 'cancelOrder' }] };

    const stage = boxStageOf(cancelling, undefined, { ...context, executed: false });

    expect(stage.inputs.map((tile) => [tile.system, tile.state, tile.label])).toEqual([['orders', 'plain', { text: 'Read an order' }]]);
    expect(stage.outputs.find((tile) => tile.system === 'orders')).toMatchObject({ state: 'down' });
  });

  // A mail box put down is written to, never read: nothing comes back from it.
  it('brings nothing back from a mail box put down', () => {
    const stage = boxStageOf(ordering([catalog], [{ system: 'mail:outbox', family: 'mail' }]), answered, context);

    expect(stage.returns).toEqual([]);
  });

  it('says no status without a run', () => {
    const stage = boxStageOf(ordering([catalog, reservation]), undefined, { ...context, executed: false });

    expect(stage.returns).toEqual([{ system: 'inventory:reservations', down: false, payloads: [] }]);
  });

  it('keeps the key of the output it leaves from, two writes to one system being two outputs', () => {
    const scenario = { ...ordering([catalog, reservation]) };
    const keyedEffects = [{ system: 'inventory:reservations', family: 'partner', label: 'Reserve the stock of an order', op: 'reserveStock', key: 'inventory:reservations:reserveStock' }];

    const stage = boxStageOf({ ...scenario, effects: keyedEffects }, answered, context);

    expect(stage.returns).toEqual([{ system: 'inventory:reservations', key: 'inventory:reservations:reserveStock', status: 200, down: false, payloads: [sample] }]);
  });
});

describe('a call of the act no mock answered', () => {
  const asks: BoxScenario = { ...places, inputs: [], effects: [], stateChanges: [], absences: [], failures: [], gherkin: [] };
  const unmocked = { operation: 'customers:directory:getCustomer', method: 'GET', path: '/customers/alice', count: 1, samples: ['{"responseStatus":404}'] };

  it('is drawn among the inputs as not mocked, what it got back behind the tile', () => {
    expect(boxStageOf(asks, { status: 'passed', unmockedQueries: [unmocked] }, context).inputs).toEqual([
      expect.objectContaining({ kind: 'tile', family: 'partner', system: 'customers:directory:getCustomer', label: { key: 'box.unmocked' }, state: 'unmocked', payloads: [{ system: unmocked.operation, samples: unmocked.samples }] }),
    ]);
  });

  it('is drawn beside the tile of its system when a step mocks another answer of it', () => {
    const partly: BoxScenario = { ...asks, inputs: [{ system: 'customers:directory', family: 'partner', ops: ['getCustomer'] }] };

    expect(boxStageOf(partly, { status: 'passed', unmockedQueries: [unmocked] }, context).inputs.map((tile) => tile.state)).toEqual(['notProduced', 'unmocked']);
  });
});
