import { describe, expect, it } from 'vitest';
import {
  defaultSourceOf,
  scenarioPickerOf,
  scenarioPickerScreenOf,
  scenarioRowOf,
  scenariosOfSource,
  sourceLabelOf,
  sourceMenuOf,
  type PickerInput,
  type PickerScenario,
} from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/scenario/pickers/scenario-reach';
import { readableLabel } from '../../../../../../../../../src/report/ui/text/labels';
import { statusSaidOf } from '../../../../../../../../../src/report/ui/text/case-labels';

const scenario = (label: string, over: Partial<PickerScenario>): PickerScenario => ({
  label,
  actions: [],
  events: [],
  domain: 'order',
  actors: [],
  inputs: [],
  effects: [],
  ...over,
});

const places = scenario('Places an order', {
  actions: ['Place an order'],
  actors: ['customer'],
  inputs: [{ family: 'partner' }],
  effects: [{ family: 'mail' }, { family: 'event' }],
  outcomes: ['201'],
  semanticSteps: 4,
});
const cancels = scenario('[orders]: cancels an order', { actions: ['Cancel an order'], actors: ['ghost'], effects: [{ family: 'database' }], outcomes: ['204'], semanticSteps: 1 });
const mails = scenario('[order.OrderConfirmed]: mails the confirmation', {
  actions: ['Mail the confirmation'],
  events: ['OrderConfirmed'],
  domain: 'notification',
  inputs: [{ family: 'event' }],
  effects: [{ family: 'mail' }],
  stateChanges: [{ family: 'database' }, { family: 'mail' }],
  semanticSteps: 3,
});
const postsRaw = scenario('posts raw', { actions: ['POST /v1/orders'], actors: ['customer'], outcomes: ['400'], semanticSteps: 0 });
const browses = scenario('browses the catalog', { domain: 'storefront', inputs: [{ family: 'ui' }], semanticSteps: 3 });
const reads = scenario('reads the catalog', { domain: 'catalog', semanticSteps: 3 });
const reserves = scenario('reserves stock', { events: ['StockReserved'], domain: 'inventory', effects: [{ family: 'database' }], semanticSteps: 5 });

const input: PickerInput<PickerScenario> = {
  scenarios: [places, cancels, mails, postsRaw, browses, reads, reserves],
  actions: [
    { name: 'Place an order', domain: 'order' },
    { name: 'Cancel an order', domain: 'order' },
    { name: 'Mail the confirmation', domain: 'notification' },
    { name: 'POST /v1/orders', domain: 'order' },
    { name: 'Archive orders', domain: 'order' },
  ],
  events: [{ id: 'OrderConfirmed' }, { id: 'StockReserved' }, { id: 'ParcelShipped' }],
  actorKinds: { customer: 'human' },
  linkedEventIds: ['StockReserved'],
  hasUnverified: (each) => each === cancels || each === reserves,
};

const labels = (scenarios: readonly PickerScenario[]) => scenarios.map((each) => each.label);

describe('the picker of the scenarios', () => {
  it('offers the actions played, the domains without a trigger, the events, the shortlists and the kind filter', () => {
    const picker = scenarioPickerOf(input);
    expect({ ...picker, richest: labels(picker.richest), toPolish: labels(picker.toPolish), withPaths: labels(picker.withPaths) }).toEqual({
      actionsByDomain: [
        { domain: 'notification', actions: ['Mail the confirmation'] },
        { domain: 'order', actions: ['Cancel an order', 'POST /v1/orders', 'Place an order'] },
      ],
      untriggered: ['catalog', 'storefront'],
      events: ['OrderConfirmed', 'StockReserved', 'ParcelShipped'],
      richest: [
        'Places an order',
        '[order.OrderConfirmed]: mails the confirmation',
        '[orders]: cancels an order',
        'browses the catalog',
        'reserves stock',
        'posts raw',
        'reads the catalog',
      ],
      toPolish: ['[orders]: cancels an order', 'posts raw'],
      withPaths: ['reserves stock'],
      anyUnverified: true,
      offersKindFilter: true,
    });
  });

  it('keeps fifteen richest scenarios and ten to polish', () => {
    const many = Array.from({ length: 20 }, (_, index) =>
      scenario(`scenario ${index}`, { actions: ['Place an order'], inputs: Array.from({ length: index % 4 }, () => ({ family: 'partner' })), semanticSteps: index % 5 }),
    );
    const picker = scenarioPickerOf({ ...input, scenarios: many });
    expect([labels(picker.richest), labels(picker.toPolish)]).toEqual([
      [
        'scenario 3',
        'scenario 7',
        'scenario 11',
        'scenario 15',
        'scenario 19',
        'scenario 2',
        'scenario 6',
        'scenario 10',
        'scenario 14',
        'scenario 18',
        'scenario 1',
        'scenario 5',
        'scenario 9',
        'scenario 13',
        'scenario 17',
      ],
      ['scenario 0', 'scenario 5', 'scenario 10', 'scenario 15', 'scenario 1', 'scenario 6', 'scenario 11', 'scenario 16', 'scenario 2', 'scenario 7'],
    ]);
  });

  it('offers no kind filter when every scenario is of the same kind', () => {
    expect(scenarioPickerOf({ ...input, scenarios: [places, cancels] }).offersKindFilter).toEqual(false);
  });
});

describe('the source of the picker', () => {
  const picker = () => scenarioPickerOf(input);

  it('starts on the first action, on the first event under the Events filter', () => {
    expect([defaultSourceOf(picker(), 'all'), defaultSourceOf(picker(), 'event'), defaultSourceOf(picker(), 'http')]).toEqual([
      { kind: 'action', name: 'Mail the confirmation' },
      { kind: 'event', id: 'OrderConfirmed' },
      { kind: 'action', name: 'Mail the confirmation' },
    ]);
  });

  it('starts on a domain without a trigger when no action is played, else on the richest', () => {
    expect([
      defaultSourceOf(scenarioPickerOf({ ...input, scenarios: [browses, reads] }), 'all'),
      defaultSourceOf(scenarioPickerOf({ ...input, scenarios: [reserves], events: [] }), 'event'),
    ]).toEqual([{ kind: 'domain', name: 'catalog' }, { kind: 'rich' }]);
  });

  it('lists the sources by kind of filter, the current one marked', () => {
    expect([
      sourceMenuOf(picker(), { kind: 'action', name: 'Place an order' }, 'all'),
      sourceMenuOf(picker(), { kind: 'event', id: 'OrderConfirmed' }, 'event'),
      sourceMenuOf(picker(), { kind: 'domain', name: 'storefront' }, 'http'),
    ]).toEqual([
      {
        specials: [
          { kind: 'rich', on: false },
          { kind: 'polish', on: false },
          { kind: 'chemins', on: false },
          { kind: 'silent', on: false },
        ],
        domains: [
          { domain: 'notification', actions: [{ name: 'Mail the confirmation', on: false }] },
          {
            domain: 'order',
            actions: [
              { name: 'Cancel an order', on: false },
              { name: 'POST /v1/orders', on: false },
              { name: 'Place an order', on: true },
            ],
          },
        ],
        untriggered: [
          { domain: 'catalog', on: false },
          { domain: 'storefront', on: false },
        ],
        events: [
          { id: 'OrderConfirmed', on: false },
          { id: 'StockReserved', on: false },
          { id: 'ParcelShipped', on: false },
        ],
      },
      {
        specials: [
          { kind: 'rich', on: false },
          { kind: 'polish', on: false },
          { kind: 'chemins', on: false },
          { kind: 'silent', on: false },
        ],
        domains: [],
        untriggered: [],
        events: [
          { id: 'OrderConfirmed', on: true },
          { id: 'StockReserved', on: false },
          { id: 'ParcelShipped', on: false },
        ],
      },
      {
        specials: [
          { kind: 'rich', on: false },
          { kind: 'polish', on: false },
          { kind: 'chemins', on: false },
          { kind: 'silent', on: false },
        ],
        domains: [
          { domain: 'notification', actions: [{ name: 'Mail the confirmation', on: false }] },
          {
            domain: 'order',
            actions: [
              { name: 'Cancel an order', on: false },
              { name: 'POST /v1/orders', on: false },
              { name: 'Place an order', on: false },
            ],
          },
        ],
        untriggered: [
          { domain: 'catalog', on: false },
          { domain: 'storefront', on: true },
        ],
        events: [],
      },
    ]);
  });

  it('names each source', () => {
    expect(
      [
        { kind: 'rich' },
        { kind: 'polish' },
        { kind: 'chemins' },
        { kind: 'silent' },
        { kind: 'event', id: 'OrderConfirmed' },
        { kind: 'domain', name: 'storefront' },
        { kind: 'action', name: 'Place an order' },
        { kind: 'pinned', scenario: places, name: 'Place an order' },
      ].map((source) => sourceLabelOf(source as Parameters<typeof sourceLabelOf>[0])),
    ).toEqual([
      { special: 'rich' },
      { special: 'polish' },
      { special: 'chemins' },
      { special: 'silent' },
      { event: 'OrderConfirmed' },
      { domain: 'storefront' },
      { name: 'Place an order' },
      { name: 'Place an order' },
    ]);
  });
});

describe('the scenarios of a source', () => {
  const picker = () => scenarioPickerOf(input);
  const of = (source: Parameters<typeof scenariosOfSource>[2], filter: 'all' | 'event' | 'http' = 'all') => labels(scenariosOfSource(input, picker(), source, filter));

  it('lists the scenarios each source reaches', () => {
    expect([
      of({ kind: 'polish' }),
      of({ kind: 'chemins' }),
      of({ kind: 'silent' }),
      of({ kind: 'event', id: 'OrderConfirmed' }),
      of({ kind: 'domain', name: 'catalog' }),
      of({ kind: 'pinned', scenario: browses, name: 'Browse' }),
      of({ kind: 'action', name: 'Place an order' }),
    ]).toEqual([
      ['[orders]: cancels an order', 'posts raw'],
      ['reserves stock'],
      ['[orders]: cancels an order', 'reserves stock'],
      ['[order.OrderConfirmed]: mails the confirmation'],
      ['reads the catalog'],
      ['browses the catalog'],
      ['Places an order'],
    ]);
  });

  it('keeps the scenarios of the kind filtered', () => {
    expect([of({ kind: 'rich' }, 'event'), of({ kind: 'rich' }, 'http'), of({ kind: 'silent' }, 'event')]).toEqual([
      ['[order.OrderConfirmed]: mails the confirmation', 'reserves stock'],
      ['Places an order', '[orders]: cancels an order', 'browses the catalog', 'posts raw', 'reads the catalog'],
      ['reserves stock'],
    ]);
  });

  it('draws each scenario of the menu with its badge, its name, its warning and its families', () => {
    expect([places, cancels, mails, browses].map((each) => scenarioRowOf(each, input.hasUnverified))).toEqual([
      { badge: { http: true }, name: 'Places an order', unverified: false, families: ['partner', 'mail', 'event'] },
      { badge: { http: true }, name: 'cancels an order', unverified: true, families: ['database'] },
      { badge: { event: 'OrderConfirmed' }, name: 'mails the confirmation', unverified: false, families: ['event', 'mail', 'database'] },
      { name: 'browses the catalog', unverified: false, families: ['ui'] },
    ]);
  });
});

describe('the screen of the picker', () => {
  const picker = scenarioPickerOf(input);
  const statuses = new Map<PickerScenario, string>([
    [places, 'passed'],
    [cancels, 'failed'],
    [mails, 'flaky'],
  ]);
  const pickerLabels = { readableLabel, statusOf: (each: PickerScenario) => statuses.get(each), statusSaid: statusSaidOf };

  it('says the source of an action, its menu, the kind filter and its scenarios, a rank beyond them choosing none', () => {
    expect(scenarioPickerScreenOf(input, picker, { source: { kind: 'action', name: 'Place an order' }, filter: 'all', chosen: 1 }, pickerLabels)).toEqual({
  heading: { key: 'explore.scenario.action' },
  source: 'Place an order',
  menu: {
    specials: [
      { kind: 'rich', label: { key: 'explore.source.rich' }, on: false },
      { kind: 'polish', label: { key: 'explore.source.polish' }, on: false },
      { kind: 'chemins', label: { key: 'explore.source.paths' }, on: false },
      { kind: 'silent', label: { key: 'explore.source.silent' }, on: false },
    ],
    domains: [
      { domain: 'notification', title: 'Notification', actions: [{ name: 'Mail the confirmation', on: false }] },
      {
        domain: 'order',
        title: 'Order',
        actions: [
          { name: 'Cancel an order', on: false },
          { name: 'POST /v1/orders', on: false },
          { name: 'Place an order', on: true },
        ],
      },
    ],
    untriggered: {
      title: { key: 'explore.group.byDomain' },
      entries: [
        { domain: 'catalog', label: 'Catalog', on: false },
        { domain: 'storefront', label: 'Storefront', on: false },
      ],
    },
    events: {
      title: { key: 'explore.group.events' },
      entries: [
        { id: 'OrderConfirmed', on: false },
        { id: 'StockReserved', on: false },
        { id: 'ParcelShipped', on: false },
      ],
    },
  },
  kinds: [
    { kind: 'all', label: { key: 'explore.kind.all' }, on: true },
    { kind: 'event', label: { key: 'explore.group.events' }, on: false },
    { kind: 'http', label: 'HTTP', on: false },
  ],
  chosen: null,
  scenarios: [
    {
      status: { status: 'passed', label: { key: 'status.passed' } },
      badge: { text: 'HTTP', title: { key: 'explore.httpAction' } },
      name: 'Places an order',
      on: false,
      unverified: null,
      families: ['partner', 'mail', 'event'],
    },
  ],
  empty: null,
});
  });

  it('heads its source field by use case, or by domain when no action is played', () => {
    const domainsOnly = { ...input, scenarios: [browses, reads] };
    const headingOf = (of: PickerInput<PickerScenario>, source: Parameters<typeof scenarioPickerScreenOf<PickerScenario>>[2]['source']) =>
      scenarioPickerScreenOf(of, scenarioPickerOf(of), { source, filter: 'all', chosen: 0 }, pickerLabels).heading;

    expect([headingOf(input, { kind: 'action', name: 'Place an order' }), headingOf(domainsOnly, { kind: 'domain', name: 'catalog' })]).toEqual([
      { key: 'explore.scenario.action' },
      { key: 'explore.scenario.domain' },
    ]);
  });

  it('says a special source, an event under the Events filter, and a source without a scenario', () => {
    const screenOf = (source: Parameters<typeof scenarioPickerScreenOf<PickerScenario>>[2]['source'], filter: 'all' | 'event' | 'http') => scenarioPickerScreenOf(input, picker, { source, filter, chosen: 0 }, pickerLabels);
    const silent = screenOf({ kind: 'silent' }, 'all');
    const event = screenOf({ kind: 'event', id: 'OrderConfirmed' }, 'event');
    const none = screenOf({ kind: 'action', name: 'Archive orders' }, 'http');
    expect([
      { source: silent.source, chosen: silent.chosen, scenarios: silent.scenarios },
      { source: event.source, menu: event.menu, kinds: event.kinds, chosen: event.chosen, scenarios: event.scenarios },
      { source: none.source, kinds: none.kinds, chosen: none.chosen, scenarios: none.scenarios, empty: none.empty },
    ]).toEqual([
  {
    source: { key: 'explore.source.silent' },
    chosen: { badge: { text: 'HTTP', title: { key: 'explore.httpAction' } }, name: 'Cancels an order' },
    scenarios: [
      {
        status: { status: 'failed', label: { key: 'status.failed' } },
        badge: { text: 'HTTP', title: { key: 'explore.httpAction' } },
        name: 'Cancels an order',
        on: true,
        unverified: { key: 'explore.source.silent' },
        families: ['database'],
      },
      {
        status: null,
        badge: { text: 'StockReserved', title: { key: 'explore.triggeredByEvent' } },
        name: 'Reserves stock',
        on: false,
        unverified: { key: 'explore.source.silent' },
        families: ['database'],
      },
    ],
  },
  {
    source: 'OrderConfirmed',
    menu: {
      specials: [
        { kind: 'rich', label: { key: 'explore.source.rich' }, on: false },
        { kind: 'polish', label: { key: 'explore.source.polish' }, on: false },
        { kind: 'chemins', label: { key: 'explore.source.paths' }, on: false },
        { kind: 'silent', label: { key: 'explore.source.silent' }, on: false },
      ],
      domains: [],
      untriggered: null,
      events: {
        title: { key: 'explore.group.events' },
        entries: [
          { id: 'OrderConfirmed', on: true },
          { id: 'StockReserved', on: false },
          { id: 'ParcelShipped', on: false },
        ],
      },
    },
    kinds: [
      { kind: 'all', label: { key: 'explore.kind.all' }, on: false },
      { kind: 'event', label: { key: 'explore.group.events' }, on: true },
      { kind: 'http', label: 'HTTP', on: false },
    ],
    chosen: { badge: { text: 'OrderConfirmed', title: { key: 'explore.triggeredByEvent' } }, name: 'Mails the confirmation' },
    scenarios: [
      {
        status: { status: 'flaky', label: 'flaky' },
        badge: { text: 'OrderConfirmed', title: { key: 'explore.triggeredByEvent' } },
        name: 'Mails the confirmation',
        on: true,
        unverified: null,
        families: ['event', 'mail', 'database'],
      },
    ],
  },
  {
    source: 'Archive orders',
    kinds: [
      { kind: 'all', label: { key: 'explore.kind.all' }, on: false },
      { kind: 'event', label: { key: 'explore.group.events' }, on: false },
      { kind: 'http', label: 'HTTP', on: true },
    ],
    chosen: null,
    scenarios: [],
    empty: { key: 'explore.noScenario' },
  },
]);
  });
});
