import { describe, expect, it } from 'vitest';
import {
  actorFacetOf,
  actorFacetStateOf,
  actorsAfterGroupToggleOf,
  useCaseFacetsOf,
  useCaseListOf,
  useCasesScreenOf,
  type UseCaseFilter,
  type UseCaseList,
  type UseCaseReading,
} from '../../../../../../../../../src/report/pages/run-report/back/explorer/screens/use-cases/list/use-case-view';
import { effectLabelSaidOf } from '../../../../../../../../../src/report/ui/text/case-labels';
import { readableLabel } from '../../../../../../../../../src/report/ui/text/labels';
import { inEnglish } from '../../../../home/in-english';

const useCases: UseCaseReading[] = [
  {
    name: 'Place an order',
    domain: 'order',
    constant: 'PLACE_ORDER',
    rights: [{ actor: 'customer' }, { actor: 'visitor' }, { actor: 'billing' }],
    dependencies: [
      { family: 'partner', system: 'payments:api' },
      { family: 'database', system: 'db:orders' },
    ],
    effects: [
      { family: 'mail', system: 'mail:outbox', label: 'Mail' },
      { family: 'event', system: 'bus:orders', label: 'Event', generic: true },
    ],
    branches: [{ outcomes: ['201', '403'] }, { outcomes: ['201', '400'] }],
  },
  {
    name: 'Cancel an order',
    domain: 'order',
    constant: null,
    rights: [{ actor: 'customer' }, { actor: 'admin' }, { actor: 'customer' }],
    dependencies: [{ system: 'payments:api' }],
    effects: [{ family: 'partner', system: 'carrier:api', label: 'carrier:api' }],
    branches: [{ outcomes: ['204', '404', '500'] }],
  },
  {
    name: 'Restock an item',
    domain: 'inventory',
    constant: 'RESTOCK',
    rights: [],
    dependencies: [],
    effects: [{ family: 'database', system: 'db:stock', label: 'Database' }],
    branches: [{ outcomes: ['302'] }],
    eventCases: [],
  },
  {
    name: 'Read the stock',
    domain: 'catalog',
    constant: 'READ_STOCK',
    rights: [{ actor: 'robot' }, { actor: 'legacy' }],
    dependencies: [{ family: 'partner', system: 'carrier:api' }],
    effects: [],
    branches: [],
  },
];

const actorKinds = { customer: 'human', visitor: 'anonymous', admin: 'human', billing: 'service', robot: 'cron' };

const scenarios = [{ actions: ['Place an order'] }, { actions: ['Place an order', 'Cancel an order'] }, { actions: ['Restock an item'] }, { actions: [] }];

const noFilter: UseCaseFilter = { actors: [], byEvent: false, api: '', domain: '', sendsMail: false, emitsEvent: false, text: '' };

const kept = (list: UseCaseList) => [list.found, list.domains.map((domain) => [domain.domain, domain.cards.map((card) => card.name)])];

describe('the facet of the actors', () => {
  const facet = () => actorFacetOf(useCases, actorKinds);

  it('groups the actors into people, systems and the unclassified, each with its use cases, then the use cases a message triggers', () => {
    expect(facet()).toEqual({
      groups: [
        {
          segment: 'human',
          actors: [
            { actor: 'admin', useCases: 1 },
            { actor: 'customer', useCases: 2 },
            { actor: 'visitor', useCases: 1 },
          ],
        },
        {
          segment: 'system',
          actors: [
            { actor: 'billing', useCases: 1 },
            { actor: 'robot', useCases: 1 },
          ],
        },
        { segment: 'none', actors: [{ actor: 'legacy', useCases: 1 }] },
      ],
      triggeredByEvent: 1,
    });
  });

  it('labels the facet and ticks the groups after the choice', () => {
    expect(
      inEnglish([
        actorFacetStateOf(facet(), [], false),
        actorFacetStateOf(facet(), ['customer'], false),
        actorFacetStateOf(facet(), [], true),
        actorFacetStateOf(facet(), ['customer'], true),
        actorFacetStateOf(facet(), ['customer', 'admin', 'visitor'], false),
      ]),
    ).toEqual([
      { label: 'All', groups: { human: 'none', system: 'none', none: 'none' } },
      { label: { actor: 'customer' }, groups: { human: 'some', system: 'none', none: 'none' } },
      { label: 'Triggered by a message', groups: { human: 'none', system: 'none', none: 'none' } },
      { label: '2 actors', groups: { human: 'some', system: 'none', none: 'none' } },
      { label: '3 actors', groups: { human: 'all', system: 'none', none: 'none' } },
    ]);
  });

  it('chooses every actor of a group, or takes them all back when all were chosen', () => {
    expect([
      actorsAfterGroupToggleOf(facet(), 'human', ['customer', 'robot']).sort(),
      actorsAfterGroupToggleOf(facet(), 'human', ['customer', 'admin', 'visitor', 'robot']).sort(),
    ]).toEqual([['admin', 'customer', 'robot', 'visitor'], ['robot']]);
  });
});

describe('the facets of the partners and the domains', () => {
  it('offers the partners the use cases depend on and their domains, sorted', () => {
    expect(useCaseFacetsOf(useCases)).toEqual({ apis: ['carrier:api', 'payments:api'], domains: ['catalog', 'inventory', 'order'] });
  });
});

describe('the list of the use cases', () => {
  it('draws each use case kept as a card, grouped by domain, and counts the scenarios without a use case', () => {
    expect(inEnglish(useCaseListOf(useCases, scenarios, noFilter, { counts: { noUseCase: 2 } }))).toEqual({
      found: 4,
      withoutUseCase: 2,
      domains: [
        { domain: 'catalog', cards: [{ name: 'Read the stock', constant: 'READ_STOCK', scenarios: 0, outcomes: [], toName: false, effects: [], actors: ['robot', 'legacy'] }] },
        {
          domain: 'inventory',
          cards: [
            {
              name: 'Restock an item',
              constant: 'RESTOCK',
              scenarios: 1,
              outcomes: [{ code: '302', tone: 'neutral' }],
              toName: false,
              effects: [{ badge: { family: 'database' }, label: 'Database', generic: false }],
              actors: [],
            },
          ],
        },
        {
          domain: 'order',
          cards: [
            {
              name: 'Place an order',
              constant: 'PLACE_ORDER',
              scenarios: 2,
              outcomes: [
                { code: '201', tone: 'ok' },
                { code: '400', tone: 'caution' },
                { code: '403', tone: 'caution' },
              ],
              toName: false,
              effects: [
                { badge: { family: 'mail' }, label: 'Mail', generic: false },
                { badge: { family: 'event' }, label: 'Event', generic: true },
              ],
              actors: ['customer', 'visitor', 'billing'],
            },
            {
              name: 'Cancel an order',
              scenarios: 1,
              outcomes: [
                { code: '204', tone: 'ok' },
                { code: '404', tone: 'caution' },
                { code: '500', tone: 'caution' },
              ],
              toName: true,
              effects: [{ badge: { system: 'carrier:api' }, label: 'carrier:api', generic: false }],
              actors: ['customer', 'admin'],
            },
          ],
        },
      ],
    });
  });

  it('keeps the use cases of the actors chosen, and those a message triggers when that is chosen', () => {
    expect([
      kept(useCaseListOf(useCases, scenarios, { ...noFilter, actors: ['visitor'] }, null)),
      kept(useCaseListOf(useCases, scenarios, { ...noFilter, byEvent: true }, null)),
      kept(useCaseListOf(useCases, scenarios, { ...noFilter, actors: ['admin'], byEvent: true }, null)),
    ]).toEqual([
      [1, [['order', ['Place an order']]]],
      [1, [['inventory', ['Restock an item']]]],
      [
        2,
        [
          ['inventory', ['Restock an item']],
          ['order', ['Cancel an order']],
        ],
      ],
    ]);
  });

  it('keeps the use cases of a partner, of a domain, that send a mail or emit a message', () => {
    expect([
      kept(useCaseListOf(useCases, scenarios, { ...noFilter, api: 'payments:api' }, null)),
      kept(useCaseListOf(useCases, scenarios, { ...noFilter, domain: 'order' }, null)),
      kept(useCaseListOf(useCases, scenarios, { ...noFilter, sendsMail: true }, null)),
      kept(useCaseListOf(useCases, scenarios, { ...noFilter, emitsEvent: true, domain: 'inventory' }, null)),
    ]).toEqual([
      [1, [['order', ['Place an order']]]],
      [2, [['order', ['Place an order', 'Cancel an order']]]],
      [1, [['order', ['Place an order']]]],
      [0, []],
    ]);
  });

  it('keeps the use cases whose name followed by its constant holds the text typed', () => {
    expect([
      kept(useCaseListOf(useCases, scenarios, { ...noFilter, text: 'Order' }, null)),
      kept(useCaseListOf(useCases, scenarios, { ...noFilter, text: 'read_' }, null)),
      kept(useCaseListOf(useCases, scenarios, { ...noFilter, text: 'stockread' }, null)),
      kept(useCaseListOf(useCases, scenarios, { ...noFilter, text: ' order ' }, { counts: {} })),
    ]).toEqual([
      [2, [['order', ['Place an order', 'Cancel an order']]]],
      [1, [['catalog', ['Read the stock']]]],
      [1, [['catalog', ['Read the stock']]]],
      [0, []],
    ]);
  });
});

const labels = { familySaid: (family: string) => `family(${family})`, effectLabelSaid: effectLabelSaidOf, readableLabel };

describe('the screen of the list of use cases', () => {
  // Two operations on one system are two effects, and still one system: the card names it once, its operations in its tooltip.
  it('says once in the tooltip a label two of its effects share', () => {
    const restock: UseCaseReading = {
      name: 'Restock a product',
      domain: 'catalog',
      constant: 'RESTOCK',
      rights: [],
      dependencies: [],
      effects: [
        { family: 'event', system: 'bus:catalog', label: 'Event', generic: true },
        { family: 'event', system: 'bus:orders', label: 'Event', generic: true },
      ],
      branches: [],
    };

    expect(useCasesScreenOf([restock], [], noFilter, null, actorKinds, labels).groups[0]?.cards[0]?.badges).toEqual([
      { text: 'family(event)', title: { key: 'family.event' }, generic: true, warn: false },
    ]);
  });

  it('gives a system touched by several effects one badge, its operations in the tooltip, starred when one of them is left to type', () => {
    const stockAlert: UseCaseReading = {
      name: 'Cancel a stock alert',
      domain: 'catalog',
      constant: 'CANCEL_STOCK_ALERT',
      rights: [],
      dependencies: [],
      effects: [
        { family: 'partner', system: 'notifications', label: 'Ask to be told when a product is back in stock' },
        { family: 'partner', system: 'notifications', label: 'Cancel a back-in-stock alert' },
        { family: 'event', system: 'bus:catalog', label: 'Product restocked' },
        { family: 'event', system: 'bus:catalog', label: 'Event', generic: true },
      ],
      branches: [],
    };

    const card = useCasesScreenOf([stockAlert], [], noFilter, null, actorKinds, labels).groups[0]?.cards[0];

    expect(card?.badges).toEqual([
      { text: 'notifications', title: { list: ['Ask to be told when a product is back in stock', 'Cancel a back-in-stock alert'], as: 'dots' }, generic: false, warn: false },
      { text: 'family(event)', title: { list: ['Product restocked', { key: 'family.event' }], as: 'dots' }, generic: true, warn: false },
    ]);
  });

  it('says the facets as nothing is chosen, the count, and every card', () => {
    expect(useCasesScreenOf(useCases, scenarios, noFilter, { counts: { noUseCase: 2 } }, actorKinds, labels)).toEqual({
  actors: {
    label: { key: 'explore.facet.all' },
    groups: [
      {
        segment: 'human',
        label: { key: 'explore.segment.people' },
        check: 'none',
        actors: [
          { actor: 'admin', name: 'Admin', count: 1, checked: false },
          { actor: 'customer', name: 'Customer', count: 2, checked: false },
          { actor: 'visitor', name: 'Visitor', count: 1, checked: false },
        ],
      },
      {
        segment: 'system',
        label: { key: 'explore.segment.systems' },
        check: 'none',
        actors: [
          { actor: 'billing', name: 'Billing', count: 1, checked: false },
          { actor: 'robot', name: 'Robot', count: 1, checked: false },
        ],
      },
      {
        segment: 'none',
        label: { key: 'explore.segment.unclassified' },
        check: 'none',
        actors: [{ actor: 'legacy', name: 'Legacy', count: 1, checked: false }],
      },
    ],
    byEvent: { label: { key: 'explore.facet.triggeredByEvent' }, count: 1, checked: false },
  },
  apis: {
    label: { key: 'explore.facet.allFeminine' },
    options: [
      { value: '', label: { key: 'explore.facet.allFeminine' }, on: true },
      { value: 'carrier:api', label: 'carrier:api', on: false },
      { value: 'payments:api', label: 'payments:api', on: false },
    ],
  },
  domains: {
    label: { key: 'explore.facet.all' },
    options: [
      { value: '', label: { key: 'explore.facet.all' }, on: true },
      { value: 'catalog', label: 'Catalog', on: false },
      { value: 'inventory', label: 'Inventory', on: false },
      { value: 'order', label: 'Order', on: false },
    ],
  },
  count: { key: 'explore.actionsFound', params: { count: 4 } },
  withoutUseCase: { key: 'explore.noUseCaseScenarios', params: { count: 2 } },
  empty: null,
  groups: [
    {
      title: 'Catalog',
      count: { key: 'common.actions', params: { count: 1 } },
      cards: [
        {
          name: 'Read the stock',
          sub: 'READ_STOCK',
          figure: { value: 0, label: { key: 'systems.stat.scenarios', params: { count: 0 } } },
          outcomes: [],
          badges: [],
          actors: { label: { key: 'action.actor' }, names: { list: ['robot', 'legacy'], as: 'comma' } },
        },
      ],
    },
    {
      title: 'Inventory',
      count: { key: 'common.actions', params: { count: 1 } },
      cards: [
        {
          name: 'Restock an item',
          sub: 'RESTOCK',
          figure: { value: 1, label: { key: 'systems.stat.scenarios', params: { count: 1 } } },
          outcomes: [{ code: '302', tone: 'neutral' }],
          badges: [{ text: 'family(database)', title: { key: 'family.database' }, generic: false, warn: false }],
          actors: null,
        },
      ],
    },
    {
      title: 'Order',
      count: { key: 'common.actions', params: { count: 2 } },
      cards: [
        {
          name: 'Place an order',
          sub: 'PLACE_ORDER',
          figure: { value: 2, label: { key: 'systems.stat.scenarios', params: { count: 2 } } },
          outcomes: [
            { code: '201', tone: 'ok' },
            { code: '400', tone: 'caution' },
            { code: '403', tone: 'caution' },
          ],
          badges: [
            { text: 'family(mail)', title: { key: 'family.mail' }, generic: false, warn: false },
            { text: 'family(event)', title: { key: 'family.event' }, generic: true, warn: false },
          ],
          actors: { label: { key: 'action.actor' }, names: { list: ['customer', 'visitor', 'billing'], as: 'comma' } },
        },
        {
          name: 'Cancel an order',
          sub: { key: 'action.rawHttpVerb' },
          figure: { value: 1, label: { key: 'systems.stat.scenarios', params: { count: 1 } } },
          outcomes: [
            { code: '204', tone: 'ok' },
            { code: '404', tone: 'caution' },
            { code: '500', tone: 'caution' },
          ],
          badges: [
            { text: { key: 'action.toName' }, generic: false, warn: true },
            { text: 'carrier:api', title: 'carrier:api', generic: false, warn: false },
          ],
          actors: { label: { key: 'action.actor' }, names: { list: ['customer', 'admin'], as: 'comma' } },
        },
      ],
    },
  ],
});
  });

  it('says the facets as actors, a partner and a domain are chosen', () => {
    const screen = useCasesScreenOf(useCases, scenarios, { ...noFilter, actors: ['customer', 'admin'], api: 'payments:api', domain: 'order' }, null, actorKinds, labels);
    expect({ actors: screen.actors, apis: screen.apis, domains: screen.domains, count: screen.count, withoutUseCase: screen.withoutUseCase }).toEqual({
  actors: {
    label: { key: 'explore.facet.actors', params: { count: 2 } },
    groups: [
      {
        segment: 'human',
        label: { key: 'explore.segment.people' },
        check: 'some',
        actors: [
          { actor: 'admin', name: 'Admin', count: 1, checked: true },
          { actor: 'customer', name: 'Customer', count: 2, checked: true },
          { actor: 'visitor', name: 'Visitor', count: 1, checked: false },
        ],
      },
      {
        segment: 'system',
        label: { key: 'explore.segment.systems' },
        check: 'none',
        actors: [
          { actor: 'billing', name: 'Billing', count: 1, checked: false },
          { actor: 'robot', name: 'Robot', count: 1, checked: false },
        ],
      },
      {
        segment: 'none',
        label: { key: 'explore.segment.unclassified' },
        check: 'none',
        actors: [{ actor: 'legacy', name: 'Legacy', count: 1, checked: false }],
      },
    ],
    byEvent: { label: { key: 'explore.facet.triggeredByEvent' }, count: 1, checked: false },
  },
  apis: {
    label: 'payments:api',
    options: [
      { value: '', label: { key: 'explore.facet.allFeminine' }, on: false },
      { value: 'carrier:api', label: 'carrier:api', on: false },
      { value: 'payments:api', label: 'payments:api', on: true },
    ],
  },
  domains: {
    label: 'Order',
    options: [
      { value: '', label: { key: 'explore.facet.all' }, on: false },
      { value: 'catalog', label: 'Catalog', on: false },
      { value: 'inventory', label: 'Inventory', on: false },
      { value: 'order', label: 'Order', on: true },
    ],
  },
  count: { key: 'explore.actionsFound', params: { count: 1 } },
  withoutUseCase: null,
});
  });

  it('says one actor chosen by its name, the use cases a message triggers chosen alone, and a list left empty', () => {
    const label = (filter: UseCaseFilter) => useCasesScreenOf(useCases, scenarios, filter, null, actorKinds, labels).actors.label;
    const empty = useCasesScreenOf(useCases, scenarios, { ...noFilter, text: 'nothing like it' }, null, actorKinds, labels);
    expect([label({ ...noFilter, actors: ['billing'] }), label({ ...noFilter, byEvent: true }), { count: empty.count, empty: empty.empty, groups: empty.groups }]).toEqual([
  'Billing',
  { key: 'explore.facet.triggeredByEvent' },
  { count: { key: 'explore.actionsFound', params: { count: 0 } }, empty: { key: 'explore.noAction' }, groups: [] },
]);
  });
});
