import { describe, expect, it } from 'vitest';
import { boxHeadOf, holesPanelOf, busyRoutesOf, servicePanelOf, type ServicePanelWords } from '../../../../../../src/report/pages/application/map/panel/service-panel-reading';
import { type LinkShown } from '../../../../../../src/report/pages/application/map/panel/event-panel-reading';

const words: ServicePanelWords = {
  serviceLinks: 'What {service} exchanges with the others',
  emits: 'Emits',
  receivesFrom: 'Receives',
  callsTo: 'Calls',
  calledBy: 'Called by',
  noLink: 'No exchange drawn',
};
const link = (event: string | null, reach: string): LinkShown => ({ nature: event === null ? 'http' : 'event', event, reach, level: null, note: null });

describe("a service's panel", () => {
  it('lists its links by group, in the order emits, receives, calls, called by, skipping the empty ones', () => {
    expect(
      servicePanelOf(
        'orders',
        { calledBy: [link(null, '← storefront')], calls: [link(null, '→ catalog'), link(null, '→ mailer')], receives: [], emits: [link('OrderConfirmed', '→ shipping')] },
        words,
      ),
    ).toEqual({
  title: 'orders',
  said: 'What orders exchanges with the others',
  groups: [
    { key: 'emits', title: 'Emits', links: [{ nature: 'event', event: 'OrderConfirmed', reach: '→ shipping', level: null, note: null }] },
    {
      key: 'calls',
      title: 'Calls',
      links: [
        { nature: 'http', event: null, reach: '→ catalog', level: null, note: null },
        { nature: 'http', event: null, reach: '→ mailer', level: null, note: null },
      ],
    },
    { key: 'calledBy', title: 'Called by', links: [{ nature: 'http', event: null, reach: '← storefront', level: null, note: null }] },
  ],
  none: null,
});
  });

  it('says it has no link when no arrow is drawn to or from it', () => {
    expect(servicePanelOf('ledger', { emits: [], receives: [], calls: [], calledBy: [] }, words)).toEqual({ title: 'ledger', said: 'What ledger exchanges with the others', groups: [], none: 'No exchange drawn' });
  });
});

const holes = [
  { heading: 'Events without a receiver (1)', holes: [{ line: 'OrderArchived ← orders', nature: 'event' }] },
  {
    heading: 'Routes not played (2)',
    holes: [
      { line: 'GET /categories · orders → catalog', nature: 'http' },
      { line: 'DELETE /reservations/:id · orders → inventory', nature: 'http' },
    ],
  },
  { heading: 'Routes without a caller (1)', holes: [{ line: 'POST /customers/{id}/erase → customers', nature: 'http' }] },
];

describe('the list of holes', () => {
  it('lists every group when all natures are shown, the chosen hole marked', () => {
    expect(holesPanelOf(holes, 'all', 2, { holesTitle: 'What no test plays yet' })).toEqual({
  title: 'What no test plays yet',
  groups: [
    { heading: 'Events without a receiver (1)', holes: [{ index: 0, line: 'OrderArchived ← orders', chosen: false }] },
    {
      heading: 'Routes not played (2)',
      holes: [
        { index: 1, line: 'GET /categories · orders → catalog', chosen: false },
        { index: 2, line: 'DELETE /reservations/:id · orders → inventory', chosen: true },
      ],
    },
    { heading: 'Routes without a caller (1)', holes: [{ index: 3, line: 'POST /customers/{id}/erase → customers', chosen: false }] },
  ],
});
  });

  it('keeps the groups of the nature shown, each hole keeping its rank in the whole list', () => {
    expect([holesPanelOf(holes, 'http', null, { holesTitle: 'What no test plays yet' }), holesPanelOf(holes, 'event', 0, { holesTitle: 'What no test plays yet' })]).toEqual([
  {
    title: 'What no test plays yet',
    groups: [
      {
        heading: 'Routes not played (2)',
        holes: [
          { index: 1, line: 'GET /categories · orders → catalog', chosen: false },
          { index: 2, line: 'DELETE /reservations/:id · orders → inventory', chosen: false },
        ],
      },
      { heading: 'Routes without a caller (1)', holes: [{ index: 3, line: 'POST /customers/{id}/erase → customers', chosen: false }] },
    ],
  },
  {
    title: 'What no test plays yet',
    groups: [{ heading: 'Events without a receiver (1)', holes: [{ index: 0, line: 'OrderArchived ← orders', chosen: true }] }],
  },
]);
  });
});

describe("the routes of a busy arrow", () => {
  it('names the caller and the called, an external API by its system, and each route, those the reader lit marked', () => {
    const routes = [
      { route: 'GET /a', lit: false },
      { route: 'GET /b', lit: true },
      { route: 'POST /c/{id}/d', lit: false },
    ];
    expect([busyRoutesOf({ from: 'orders', to: 'catalog' }, routes), busyRoutesOf({ from: 'orders', system: 'carrier:api' }, routes.slice(0, 1)), busyRoutesOf({ from: 'storefront' }, routes.slice(0, 1))]).toEqual([
  {
    title: 'orders → catalog',
    routes: [
      { route: 'GET /a', lit: false },
      { route: 'GET /b', lit: true },
      { route: 'POST /c/{id}/d', lit: false },
    ],
  },
  { title: 'orders → carrier:api', routes: [{ route: 'GET /a', lit: false }] },
  { title: 'storefront → ?', routes: [{ route: 'GET /a', lit: false }] },
]);
  });
});

const boxWords = { open: 'Open in the report of {service}', failed: 'failed', passed: 'passed' };
const mark = { letters: 'OR', hue: 60 };

describe("the head of the Box", () => {
  it('names the scenario, where it lives, its status, the way to its report, the arrow it was reached from and its place', () => {
    expect(
      boxHeadOf(
        { service: 'orders', title: 'Pays twice', address: 'features/pay/pay twice.feature:12', status: 'failed' },
        { mark, report: '../../projects/orders/' },
        { kind: 'edge', from: 'orders', to: 'shipping', event: 'OrderConfirmed' },
        { at: 2, total: 5 },
        boxWords,
      ),
    ).toEqual({
  mark: { letters: 'OR', hue: 60 },
  title: 'Pays twice',
  service: 'orders',
  address: 'features/pay/pay twice.feature:12',
  status: { text: 'failed', failed: true },
  open: {
    text: 'Open in the report of orders',
    href: '../../projects/orders/#explore=scenario&view=box&scenario=features%2Fpay%2Fpay%20twice.feature%3A12',
  },
  from: 'orders → shipping · OrderConfirmed',
  place: '3 / 5',
});
  });

  it('says an HTTP arrow by its title and the route chosen, an event arrow without receiver by a question mark, and nothing without an arrow', () => {
    const scenario = { service: 'orders', title: 'Reserves', address: 'reserve.feature:3', status: 'passed' };
    const quiet = { service: 'orders', title: 'Reserves', address: 'reserve.feature:3' };
    expect([
      boxHeadOf(scenario, { mark }, { kind: 'call', title: 'orders → inventory', route: 'POST /reservations' }, { at: 0, total: 1 }, boxWords),
      boxHeadOf(quiet, { mark }, { kind: 'call', title: 'orders → inventory', route: null }, { at: 0, total: 2 }, boxWords),
      boxHeadOf(quiet, { mark }, { kind: 'edge', from: 'orders', event: 'OrderArchived' }, { at: 1, total: 2 }, boxWords),
      boxHeadOf(quiet, { mark }, null, { at: 0, total: 1 }, boxWords),
    ]).toEqual([
  {
    mark: { letters: 'OR', hue: 60 },
    title: 'Reserves',
    service: 'orders',
    address: 'reserve.feature:3',
    status: { text: 'passed', failed: false },
    open: null,
    from: 'orders → inventory · POST /reservations',
    place: '1 / 1',
  },
  {
    mark: { letters: 'OR', hue: 60 },
    title: 'Reserves',
    service: 'orders',
    address: 'reserve.feature:3',
    status: null,
    open: null,
    from: 'orders → inventory',
    place: '1 / 2',
  },
  {
    mark: { letters: 'OR', hue: 60 },
    title: 'Reserves',
    service: 'orders',
    address: 'reserve.feature:3',
    status: null,
    open: null,
    from: 'orders → ? · OrderArchived',
    place: '2 / 2',
  },
  {
    mark: { letters: 'OR', hue: 60 },
    title: 'Reserves',
    service: 'orders',
    address: 'reserve.feature:3',
    status: null,
    open: null,
    from: '',
    place: '1 / 1',
  },
]);
  });
});
