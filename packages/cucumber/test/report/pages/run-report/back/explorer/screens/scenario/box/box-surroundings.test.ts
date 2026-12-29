import { describe, expect, it } from 'vitest';
import { crossLanesOf, crossLanesScreenOf, zoomScreenOf, zoomScenarioIndexOf, type CrossLinkReading } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/cross-lanes';
import { handlersNoteOf, staticCallsOfRun, type SceneScreen } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/box-scene-screen';
import { scenarioHeadScreenOf, stacksBarScreenOf, waysBarScreenOf, drawnViewOf, offersSequenceView, scenarioFlowOf, scenarioHeadOf, shownViewOf, stacksBarOf, waysBarOf, type HeadRun, type HeadScenario } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/scenario-head';
import { type BoxContext } from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/box/box-stage';
import { effectLabelSaidOf, statusSaidOf } from '../../../../../../../../../src/report/ui/text/case-labels';
import { readableLabel } from '../../../../../../../../../src/report/ui/text/labels';

const context: BoxContext = { systems: [{ name: 'bus:orders', family: 'event' }], apis: [], actorKinds: {}, front: false, executed: true, draftRequests: {}, headed: true };
const playedActions = [
  { name: 'Place an order', domain: 'order' },
  { name: 'Mail the confirmation', domain: 'notification' },
];

const places: HeadScenario = {
  key: 'place:3',
  feature: 'features/order/place.feature',
  scenario: 'Places an order for <items> items',
  label: '[orders]: places an order for 3 items',
  line: 3,
  domain: 'checkout',
  actions: ['Place an order'],
  actors: ['customer', 'auditor'],
  startedBy: { actors: ['customer', 'auditor'] },
  events: [],
  emittedEvents: ['OrderPlaced', 'StockReserved'],
  inputs: [
    { system: 'customers:directory', family: 'partner', ops: ['getCustomer'] },
    { system: 'carrier:api', family: 'partner', ops: ['track'] },
    { system: 'db:stock', family: 'database', ops: ['select'] },
  ],
  effects: [
    { system: 'mail:outbox', family: 'mail', label: 'Mail', op: 'send' },
    { system: 'bus:orders', family: 'event', label: 'Event' },
  ],
  stateChanges: [{ system: 'cache:sessions', family: 'cache', label: 'Cache' }],
  outcomes: ['201'],
  failures: [],
  gherkin: [
    { text: 'Given the user Alice exists', role: 'context', semantic: true, ways: { ways: ['through the API', 'through the page'] } },
    { text: 'When Alice places an order', role: 'action', semantic: true, ways: { ways: ['by the form', 'by the cart'] } },
    { text: 'Then she is told', role: 'outcome', semantic: true, ways: { ways: ['through the API'] } },
  ],
};

const run: HeadRun = {
  status: 'passed',
  durationMs: 1234,
  consumedQueries: [
    { system: 'customers:directory:getCustomer', samples: ['user'] },
    { system: 'rates:api:getRate', kind: 'query', samples: ['rate'] },
  ],
  seededStates: [{ system: 'db:catalog.product', samples: ['product'] }],
  observedEffects: [
    { system: 'kafka:orders', samples: ['not json', '{"type":"OrderPlaced","id":1}'] },
    { system: 'kafka:stock', samples: ['{"type":"StockReserved"}'] },
  ],
  silentEffects: [
    { system: 'carrier:api:book', samples: ['{"responseStatus":503}'] },
    { system: 'db:audit', samples: ['{"responseStatus":200}'] },
  ],
  otherReactions: [{ system: 'db:ledger' }, { system: 'mail:archive' }],
  staticCalls: [
    { method: 'GET', path: '/rates', count: 3, operation: 'rates:api:getRate', samples: ['r'] },
    { method: 'POST', path: '/audit', count: 1 },
  ],
};

describe('the head of a scenario', () => {
  it('says its domain, its core, its whole name, where it comes from, its status and its flow', () => {
    expect(scenarioHeadOf(places, run, { ...context, playedActions })).toEqual({
      domain: 'order',
      coreKind: 'useCase',
      coreName: { text: 'Place an order' },
      lede: { name: 'Places an order for <items> items' },
      feature: 'features/order/place.feature',
      line: 3,
      actors: ['customer', 'auditor'],
      status: 'passed',
      durationMs: 1234,
      flow: { read: 4, written: 3, potential: 2 },
    });
  });

  it('says the journey of a scenario without trigger, and the domain of the scenario', () => {
    const browses: HeadScenario = { ...places, label: 'browses the catalog', actions: [], actors: [], startedBy: undefined, journey: ['/', '/catalog'] };
    expect(scenarioHeadOf(browses, undefined, { ...context, executed: false, playedActions })).toEqual({
      domain: 'checkout',
      coreKind: 'scenario',
      coreName: { scenario: 'browses the catalog' },
      lede: { journey: ['/', '/catalog'] },
      feature: 'features/order/place.feature',
      line: 3,
      actors: [],
      flow: { read: 3, written: 3, potential: 0 },
    });
  });

  it('leaves the whole name out when the core already says it', () => {
    const named: HeadScenario = { ...places, label: 'place an order', scenario: 'place an order' };
    expect(scenarioHeadOf(named, { ...run, durationMs: undefined }, { ...context, playedActions }).lede).toEqual(undefined);
  });

  it('counts as written what the run saw move while the scenario is not migrated yet, as its Box draws it', () => {
    const notMigrated: HeadRun = { ...run, observedEffects: [], silentEffects: [], effectsWhileNotMigrated: [{ system: 'mail:outbox:send', samples: ['mail'] }, { system: 'db:orders', samples: ['row'] }] };

    expect(scenarioFlowOf(places, notMigrated, context).written).toBe(2);
  });

  it('counts once, as its Box draws it, an expected call that only a change no step checked shows', () => {
    const reserving: HeadScenario = { ...places, effects: [{ system: 'inventory:reservations', family: 'partner', label: 'Reserve the stock', op: 'reserveStock' }], stateChanges: [] };
    const call = { system: 'inventory:reservations → reserveStock', systemName: 'inventory:reservations:reserveStock', systemKey: 'inventory:reservations', samples: ['{"method":"POST"}'] };

    expect(scenarioFlowOf(reserving, { ...run, observedEffects: [], silentEffects: [call] }, context).written).toBe(1);
  });

  it('counts as read what its Box draws among the inputs: a mocked command whose answer comes back from its output is not one', () => {
    const refunding: HeadScenario = {
      ...places,
      inputs: [{ system: 'payments:refunds', family: 'partner', ops: ['Refund a payment'], kinds: { 'Refund a payment': 'command' }, failing: false }],
      effects: [{ system: 'payments:refunds', family: 'partner', label: 'Refund a payment', op: 'refundPayment' }],
      stateChanges: [],
    };

    expect(scenarioFlowOf(refunding, { ...run, consumedQueries: [], seededStates: [], observedEffects: [], silentEffects: [] }, { ...context, executed: false }).read).toBe(0);
  });

  it('counts as read a query no mock answered, which its Box draws among the inputs', () => {
    const unmocked = { operation: 'rates:api:getRate', method: 'GET', path: '/rates', count: 1, samples: [] };

    expect(scenarioFlowOf(places, { ...run, unmockedQueries: [unmocked] }, context).read).toBe(scenarioFlowOf(places, run, context).read + 1);
  });

  it('counts the flow with the writes another handler may have made', () => {
    expect([
      scenarioFlowOf(places, run, context),
      scenarioFlowOf(places, { ...run, observedEffects: [], silentEffects: [] }, context),
      scenarioFlowOf(places, { ...run, otherReactions: [] }, context),
      scenarioFlowOf({ ...places, inputs: places.inputs.map((input) => (input.system === 'carrier:api' ? { ...input, failing: true, downOps: input.ops } : input)) }, run, context),
    ]).toEqual([
      { read: 4, written: 3, potential: 2 },
      { read: 4, written: 0, potential: 2 },
      { read: 4, written: 3, potential: 0 },
      { read: 5, written: 3, potential: 2 },
    ]);
  });
});

describe('the ways and the stacks of a scenario', () => {
  const variants = (reference: HeadScenario) =>
    reference.key === 'place:3'
      ? [
          { way: 'by the cart', status: 'failed' },
          { way: 'through the page', status: 'passed' },
        ]
      : [];
  const status = (reference: HeadScenario) => (reference.key === 'place:3' ? 'passed' : undefined);

  it('offers the default ways and each variant, the current one marked', () => {
    expect([
      waysBarOf(places, variants, status, false),
      waysBarOf({ ...places, wayOf: { reference: places, way: 'by the cart' } }, variants, status, false),
      waysBarOf(places, variants, status, true),
      waysBarOf({ ...places, stackOf: { reference: places, stack: 'mongo' } }, variants, status, false),
      waysBarOf({ ...places, gherkin: [] }, variants, status, false).map((chip) => chip.label),
    ]).toEqual([
      [
        { label: { defaultWays: 'through the API · by the form' }, way: '', status: 'passed', on: true },
        { label: { way: 'by the cart' }, way: 'by the cart', status: 'failed', on: false },
        { label: { way: 'through the page' }, way: 'through the page', status: 'passed', on: false },
      ],
      [
        { label: { defaultWays: 'through the API · by the form' }, way: '', status: 'passed', on: false },
        { label: { way: 'by the cart' }, way: 'by the cart', status: 'failed', on: true },
        { label: { way: 'through the page' }, way: 'through the page', status: 'passed', on: false },
      ],
      [],
      [],
      [{ byDefault: true }, { way: 'by the cart' }, { way: 'through the page' }],
    ]);
  });

  it('offers each stack with the status of the scenario on it, a stack that left it out greyed', () => {
    const matrix = { stacks: ['postgres', 'mongo', 'sqlite'], scenarios: { 'place:3': { postgres: 'passed', mongo: 'failed' } }, filters: { sqlite: { tags: 'not @orders' } } };
    expect([
      stacksBarOf(places, matrix, (reference) => reference.key ?? ''),
      stacksBarOf({ ...places, key: 'place:3 · on mongo', stackOf: { reference: places, stack: 'mongo' } }, matrix, (reference) => reference.key ?? ''),
      stacksBarOf(places, undefined, (reference) => reference.key ?? ''),
    ]).toEqual([
      [
        { stack: 'postgres', status: 'passed', on: true },
        { stack: 'mongo', status: 'failed', on: false },
        { stack: 'sqlite', tags: 'not @orders', on: false },
      ],
      [
        { stack: 'postgres', status: 'passed', on: false },
        { stack: 'mongo', status: 'failed', on: true },
        { stack: 'sqlite', tags: 'not @orders', on: false },
      ],
      [],
    ]);
  });
});

describe('the view shown for a scenario', () => {
  it('shows the Box where the view chosen cannot be drawn', () => {
    const choice = { viewMode: 'sequence' as const, boxShownFor: null, front: false, hasReplay: false };
    expect([
      offersSequenceView(false),
      offersSequenceView(true),
      shownViewOf(choice, 'place:3'),
      shownViewOf({ ...choice, front: true }, 'place:3'),
      shownViewOf({ ...choice, boxShownFor: 'place:3' }, 'place:3'),
      shownViewOf({ ...choice, boxShownFor: 'other:1' }, 'place:3'),
      shownViewOf({ ...choice, viewMode: 'replay' }, 'place:3'),
      drawnViewOf({ ...choice, viewMode: 'replay' }, 'place:3'),
      drawnViewOf({ ...choice, viewMode: 'replay', hasReplay: true }, 'place:3'),
    ]).toEqual([true, false, 'sequence', 'box', 'box', 'sequence', 'replay', 'box', 'replay']);
  });
});

describe('the lanes towards the other services', () => {
  const links: CrossLinkReading[] = [
    {
      eventId: 'OrderPlaced',
      fromService: 'orders',
      toService: 'shipping',
      toIndex: 2,
      toScenarios: 3,
      toReceived: ['{"type":"OrderPlaced"}'],
      toEffects: [
        { family: 'event', label: 'Event', samples: ['shipped'], observedIn: ['Ships', 'Ships fast', 'Ships late'], checkedAbsentIn: [] },
        { family: 'mail', label: 'Mail', observedIn: [], checkedAbsentIn: ['Ships quietly'] },
        { family: 'database', label: 'Database', observedIn: ['Ships'], checkedAbsentIn: ['Ships fast', 'Ships late'] },
        { family: 'partner', label: 'carrier:api' },
      ],
      onward: [{ eventId: 'ParcelShipped', fromService: 'shipping', toService: 'storefront', toIndex: 4 }],
    },
    { eventId: 'StockReserved', fromService: 'inventory', toService: 'orders' },
    { eventId: 'OrderConfirmed', fromService: 'billing', fromIndex: 1, toService: 'orders' },
    { eventId: 'OrderPlaced', fromService: 'billing', toService: 'orders' },
  ];

  it('draws the services downstream and upstream of this one', () => {
    expect([
      crossLanesOf({ ...places, events: ['OrderConfirmed', 'OrderPlaced'] }, run.observedEffects ?? [], links, 'orders'),
      crossLanesOf(places, run.observedEffects ?? [], links, 'billing'),
    ]).toEqual([
      {
        upstream: [
          { eventId: 'OrderConfirmed', fromService: 'billing', fromIndex: 1 },
          {
            eventId: 'OrderPlaced',
            fromService: 'billing',
            emitted: [{ system: 'OrderPlaced', summary: { key: 'box.messageOnWire' }, samples: ['not json', '{"type":"OrderPlaced","id":1}'] }],
          },
        ],
        downstream: [
          {
            eventId: 'OrderPlaced',
            toService: 'shipping',
            toIndex: 2,
            received: [{ system: 'OrderPlaced', summary: { key: 'box.messageReceived' }, samples: ['{"type":"OrderPlaced"}'] }],
            receivers: { key: 'chain.receiversZoom', params: { count: 3 } },
            reactions: [
              {
                family: 'event',
                label: 'Event',
                reaction: [{ key: 'chain.seenInAll', params: { count: 3 } }],
                tip: ['✓ Ships', '✓ Ships fast', '✓ Ships late'],
                neverSeen: false,
                payloads: [{ system: 'Event', summary: { key: 'box.messagePushed' }, samples: ['shipped'] }],
              },
              {
                family: 'mail',
                label: 'Mail',
                reaction: [
                  { key: 'chain.neverSeen', params: { count: 3 } },
                  { key: 'chain.checkedAbsent', params: { count: 1 } },
                ],
                tip: ['∅ Ships quietly'],
                neverSeen: true,
              },
              {
                family: 'database',
                label: 'Database',
                reaction: [
                  { key: 'chain.seenIn', params: { seen: 1, total: 3 } },
                  { key: 'chain.checkedAbsent', params: { count: 2 } },
                ],
                tip: ['✓ Ships', '∅ Ships fast', '∅ Ships late'],
                neverSeen: false,
              },
              { family: 'partner', label: 'carrier:api', reaction: [{ key: 'chain.reactionOf', params: { count: 3 } }], tip: [], neverSeen: false },
            ],
            onward: [{ eventId: 'ParcelShipped', toService: 'storefront', toIndex: 4, receivers: { key: 'chain.useCaseZoom' }, reactions: [], onward: [] }],
          },
        ],
      },
      { upstream: [], downstream: [{ eventId: 'OrderPlaced', toService: 'orders', receivers: { key: 'chain.useCaseZoom' }, reactions: [], onward: [] }] },
    ]);
  });

  it('zooms on the receiving scenario that has the most outputs', () => {
    const receiver = (effects: number, emitted: number, changes: number): HeadScenario => ({
      ...places,
      effects: places.effects.slice(0, effects),
      emittedEvents: Array.from({ length: emitted }, () => 'E'),
      stateChanges: Array.from({ length: changes }, () => ({ system: 'cache:x', family: 'cache', label: 'Cache' })),
    });
    expect([zoomScenarioIndexOf([receiver(1, 0, 0), receiver(0, 2, 1), receiver(2, 1, 0), receiver(1, 1, 1)]), zoomScenarioIndexOf([receiver(0, 0, 0)])]).toEqual([1, 0]);
  });
});

describe('the calls the run saw undeclared', () => {
  it('counts the static calls and names each by its operation', () => {
    expect([staticCallsOfRun(run), staticCallsOfRun(undefined)]).toEqual([
      {
        total: 4,
        calls: [
          {
            label: 'rates:api · getRate',
            method: 'GET',
            path: '/rates',
            count: 3,
            payloads: [{ system: 'rates:api:getRate', change: { kind: 'entries', count: 3 }, samples: ['r'] }],
          },
          { method: 'POST', path: '/audit', count: 1 },
        ],
      },
      { total: 0, calls: [] },
    ]);
  });
});

describe('the screens of the head and its bars', () => {
  const labels = { readableLabel, statusSaid: statusSaidOf, pageLabel: (route: string) => `page(${route})` };

  it('says the head of a scenario of a use case: its eyebrow, its title, its whole name, its actors, its status and its flow', () => {
    expect(scenarioHeadScreenOf(places, run, { ...context, playedActions }, labels)).toEqual({
  eyebrow: { key: 'scenario.head.eyebrow', params: { domain: 'Order', kind: { key: 'box.core.useCase' } } },
  title: 'Place an order',
  lede: 'Places an order for <items> items',
  where: 'features/order/place.feature:3',
  playedBy: { label: { key: 'scenario.head.playedBy' }, actors: 'Customer, Auditor' },
  unobserved: [],
  status: { status: 'passed', label: { key: 'status.passed' }, duration: '1.2 s' },
  flow: {
    read: 4,
    written: 3,
    potential: { count: 2, title: { key: 'scenario.head.potential', params: { count: 2 } } },
    label: { key: 'scenario.head.flowWithPotential' },
  },
});
  });

  it('says the head of a scenario without trigger: its journey, no actor, no status, a flow without potential', () => {
    const browses: HeadScenario = { ...places, label: 'browses the catalog', actions: [], actors: [], startedBy: undefined, journey: ['/', '/catalog'], domain: 'storefront_pages' };
    expect([
      scenarioHeadScreenOf(browses, undefined, { ...context, executed: false, playedActions }, labels),
      scenarioHeadScreenOf({ ...places, label: 'place an order', scenario: 'place an order' }, { ...run, durationMs: 250.6, otherReactions: [], status: 'flaky' }, { ...context, playedActions }, labels),
      scenarioHeadScreenOf(places, { ...run, observedEffects: [], silentEffects: [], durationMs: undefined }, { ...context, playedActions }, labels).flow,
    ]).toEqual([
  {
    eyebrow: { key: 'scenario.head.eyebrow', params: { domain: 'Storefront pages', kind: { key: 'box.core.scenario' } } },
    title: 'Browses the catalog',
    lede: 'page(/) › page(/catalog)',
    where: 'features/order/place.feature:3',
    playedBy: null,
    unobserved: [],
    status: null,
    flow: { read: 3, written: 3, potential: null, label: { key: 'scenario.head.flow' } },
  },
  {
    eyebrow: { key: 'scenario.head.eyebrow', params: { domain: 'Order', kind: { key: 'box.core.useCase' } } },
    title: 'Place an order',
    lede: null,
    where: 'features/order/place.feature:3',
    playedBy: { label: { key: 'scenario.head.playedBy' }, actors: 'Customer, Auditor' },
    unobserved: [],
    status: { status: 'flaky', label: 'flaky', duration: '251 ms' },
    flow: { read: 4, written: 3, potential: null, label: { key: 'scenario.head.flow' } },
  },
  {
    read: 4,
    written: 0,
    potential: { count: 2, title: { key: 'scenario.head.potential', params: { count: 2 } } },
    label: { key: 'scenario.head.flowPotential' },
  },
]);
  });

  it('says once a refused channel several views read, and apart one refused for another cause', () => {
    const refused = (system: string, cause: string) => ({ reason: 'channelRefused' as const, system, cause });
    const unobserved = [refused('push:orders', 'Refused (401).'), refused('push:news', 'Refused (401).'), refused('push:alerts', 'Refused (503).')];

    expect(scenarioHeadScreenOf(places, { ...run, unobserved }, { ...context, playedActions }, labels).unobserved.map(({ params }) => [params?.['system'], params?.['cause']])).toEqual([
      ['push:orders, push:news', 'Refused (401).'],
      ['push:alerts', 'Refused (503).'],
    ]);
  });

  it('says each system the run could not see in the scenario', () => {
    const unobserved = [{ reason: 'channelRefused' as const, system: 'push:live', cause: 'Refused (401).' }, { reason: 'busLate' as const, system: 'default', waitedMs: 500 }];

    expect(scenarioHeadScreenOf(places, { ...run, unobserved }, { ...context, playedActions }, labels).unobserved).toMatchObject([
      { key: 'scenario.head.unobserved.channelRefused', params: { system: 'push:live', cause: 'Refused (401).' } },
      { key: 'scenario.head.unobserved.busLate', params: { system: 'default', waitedMs: 500 } },
    ]);
  });

  it('leaves to the top of the report the bus that could not tell what was on its way, true of every scenario', () => {
    const unobserved = [{ reason: 'busUnverified' as const, system: 'alerts' }];

    expect(scenarioHeadScreenOf(places, { ...run, unobserved }, { ...context, playedActions }, labels).unobserved).toEqual([]);
  });

  it('says the bars of the ways and of the stacks', () => {
    expect([
      waysBarScreenOf(
        [
          { label: { defaultWays: 'through the API · by the form' }, way: '', status: 'passed', on: true },
          { label: { byDefault: true }, way: 'x', on: false },
          { label: { way: 'by the cart' }, way: 'by the cart', status: 'flaky', on: false },
        ],
        statusSaidOf,
      ),
      waysBarScreenOf([], statusSaidOf),
      stacksBarScreenOf(
        [
          { stack: 'postgres', status: 'passed', on: true },
          { stack: 'sqlite', tags: 'not @orders', on: false },
        ],
        statusSaidOf,
      ),
    ]).toEqual([
  {
    label: { key: 'front.scenario.ways' },
    chips: [
      { way: '', label: 'through the API · by the form', on: true, status: { status: 'passed', label: { key: 'status.passed' } } },
      { way: 'x', label: { key: 'ways.byDefault' }, on: false, status: null },
      { way: 'by the cart', label: 'by the cart', on: false, status: { status: 'flaky', label: 'flaky' } },
    ],
  },
  null,
  {
    label: { key: 'explore.stacks' },
    chips: [
      { stack: 'postgres', on: true, played: true, status: 'passed', title: { key: 'status.passed' } },
      { stack: 'sqlite', on: false, played: false, status: null, title: { key: 'explore.stackNotPlayed', params: { stack: 'sqlite', tags: 'not @orders' } } },
    ],
  },
]);
  });

  it('asks whether other handlers listen, with the leads when the run saw unchecked effects', () => {
    expect([handlersNoteOf(true), handlersNoteOf(false)]).toEqual([
  {
    question: { key: 'box.handlers.question' },
    text: { key: 'box.handlers.ifSoList' },
    items: [{ key: 'box.handlers.provenance' }, { key: 'box.handlers.unchecked' }],
  },
  { question: { key: 'box.handlers.question' }, text: { key: 'box.handlers.ifSo' }, items: null },
]);
  });
});

describe('the screens of the lanes and of the zoom', () => {
  const links: CrossLinkReading[] = [
    {
      eventId: 'OrderPlaced',
      fromService: 'orders',
      toService: 'shipping',
      toIndex: 2,
      toScenarios: 3,
      toReceived: ['{"type":"OrderPlaced"}'],
      toEffects: [
        { family: 'event', label: 'Event', samples: ['shipped'], observedIn: ['Ships', 'Ships fast', 'Ships late'], checkedAbsentIn: [] },
        { family: 'mail', label: 'Mail', observedIn: [], checkedAbsentIn: ['Ships quietly'] },
        { family: 'database', label: 'Database', observedIn: ['Ships'], checkedAbsentIn: ['Ships fast', 'Ships late'] },
        { family: 'partner', label: 'carrier:api' },
      ],
      onward: [{ eventId: 'ParcelShipped', fromService: 'shipping', toService: 'storefront', toIndex: 4 }],
    },
    { eventId: 'StockReserved', fromService: 'inventory', toService: 'orders' },
    { eventId: 'OrderConfirmed', fromService: 'billing', fromIndex: 1, toService: 'orders' },
    { eventId: 'OrderPlaced', fromService: 'billing', toService: 'orders' },
  ];

  it('says the lanes downstream and upstream, and the buttons that unfold them', () => {
    expect([
      crossLanesScreenOf(crossLanesOf({ ...places, events: ['OrderConfirmed', 'OrderPlaced'] }, run.observedEffects ?? [], links, 'orders'), effectLabelSaidOf),
      crossLanesScreenOf({ upstream: [], downstream: [] }, effectLabelSaidOf),
    ]).toEqual([
  {
    downstream: [
      {
        input: {
          event: 'OrderPlaced',
          name: { key: 'chain.input' },
          sub: 'shipping',
          payloads: [{ system: 'OrderPlaced', summary: { key: 'box.messageReceived' }, samples: ['{"type":"OrderPlaced"}'] }],
          payloadBadge: '◉ payload',
        },
        service: { name: 'shipping', index: 2, event: 'OrderPlaced', sub: { key: 'chain.receiversZoom', params: { count: 3 } } },
        reactions: [
          {
            family: 'event',
            name: { key: 'family.event' },
            sub: { list: [{ key: 'chain.seenInAll', params: { count: 3 } }], as: 'dots' },
            tip: '✓ Ships\n✓ Ships fast\n✓ Ships late',
            neverSeen: false,
            payloads: [{ system: 'Event', summary: { key: 'box.messagePushed' }, samples: ['shipped'] }],
            payloadBadge: '◉ payload',
          },
          {
            family: 'mail',
            name: { key: 'family.mail' },
            sub: { list: [
                { key: 'chain.neverSeen', params: { count: 3 } },
                { key: 'chain.checkedAbsent', params: { count: 1 } },
              ], as: 'dots' },
            tip: '∅ Ships quietly',
            neverSeen: true,
            payloads: null,
            payloadBadge: null,
          },
          {
            family: 'database',
            name: { key: 'family.database' },
            sub: { list: [
                { key: 'chain.seenIn', params: { seen: 1, total: 3 } },
                { key: 'chain.checkedAbsent', params: { count: 2 } },
              ], as: 'dots' },
            tip: '✓ Ships\n∅ Ships fast\n∅ Ships late',
            neverSeen: false,
            payloads: null,
            payloadBadge: null,
          },
          {
            family: 'partner',
            name: 'carrier:api',
            sub: { list: [{ key: 'chain.reactionOf', params: { count: 3 } }], as: 'dots' },
            tip: '',
            neverSeen: false,
            payloads: null,
            payloadBadge: null,
          },
        ],
        onward: [
          {
            input: { event: 'ParcelShipped', name: { key: 'chain.input' }, sub: 'storefront', payloads: null, payloadBadge: null },
            service: { name: 'storefront', index: 4, event: 'ParcelShipped', sub: { key: 'chain.useCaseZoom' } },
            reactions: [],
            onward: [],
          },
        ],
      },
    ],
    upstream: [
      {
        service: { name: 'billing', sub: { key: 'chain.service' }, index: 1 },
        output: { event: 'OrderConfirmed', name: { key: 'chain.output' }, sub: 'billing', payloads: null, payloadBadge: null },
      },
      {
        service: { name: 'billing', sub: { key: 'chain.service' }, index: null },
        output: {
          event: 'OrderPlaced',
          name: { key: 'chain.output' },
          sub: 'billing',
          payloads: [{ system: 'OrderPlaced', summary: { key: 'box.messageOnWire' }, samples: ['not json', '{"type":"OrderPlaced","id":1}'] }],
          payloadBadge: '◉ payload',
        },
      },
    ],
    reveal: { down: { key: 'chain.seeOutputs' }, up: { key: 'chain.seeOrigin' } },
  },
  { downstream: [], upstream: [], reveal: { down: null, up: null } },
]);
  });

  it('says the bar of the zoom and the scene of the scenario shown under its own name', () => {
    const receivers: HeadScenario[] = [
      { ...places, label: '[shipping]: ships an order', effects: [], emittedEvents: [], stateChanges: [] },
      { ...places, label: 'ships fast' },
    ];
    const scene = {
      trigger: { unknown: { key: 'box.unknownActor' } },
      headings: { inputs: { key: 'box.inputs' }, outputs: { key: 'box.outputs' } },
      inputs: [],
      outputs: [],
      returns: [],
      noInput: { key: 'box.noInput' },
      noOutput: { key: 'box.noSideEffect' },
      core: { kind: { key: 'box.core.useCase' }, name: 'Ship an order', sub: { text: 'POST /ship', route: true }, status: null, draft: { watermark: { key: 'box.draft' }, banner: { key: 'box.draftBanner', params: { count: 1 } } } },
      http: null,
      handlers: { question: { key: 'box.handlers.question' }, text: { key: 'box.handlers.ifSo' }, items: null },
      unmocked: null,
      undeclaredCalls: null,
      unverifiedCalls: null,
      staticCalls: null,
    } as SceneScreen;
    expect([zoomScreenOf(receivers, 0, 'demo-shop', 'shipping', scene), zoomScreenOf(receivers, 1, undefined, 'shipping', scene).crumb]).toEqual([
  {
    crumb: { project: 'demo-shop', service: 'shipping' },
    chooser: {
      label: { key: 'chain.scenario' },
      options: [
        { label: { key: 'chain.option', params: { name: 'Ships an order', outputs: { key: 'chain.outputs', params: { count: 0 } } } }, best: false, on: true },
        { label: { key: 'chain.option', params: { name: 'Ships fast', outputs: { key: 'chain.outputs', params: { count: 5 } } } }, best: true, on: false },
      ],
      reduce: { key: 'chain.reduce' },
    },
    scene: {
      trigger: { unknown: { key: 'box.unknownActor' } },
      headings: { inputs: { key: 'box.inputs' }, outputs: { key: 'box.outputs' } },
      inputs: [],
      outputs: [],
      returns: [],
      noInput: { key: 'box.noInput' },
      noOutput: { key: 'box.noSideEffect' },
      core: { kind: { key: 'box.core.useCase' }, name: 'Ship an order', sub: { text: 'Ships an order', route: false }, status: null, draft: null },
      http: null,
      handlers: null,
      unmocked: null,
      undeclaredCalls: null,
      unverifiedCalls: null,
      staticCalls: null,
    },
  },
  { project: '', service: 'shipping' },
]);
  });
});
