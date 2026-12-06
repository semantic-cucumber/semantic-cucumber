import { describe, expect, it } from 'vitest';
import { arrowScenariosOf, callPanelOf, panelPayloadOf, type ArrowEntry, type ArrowScenariosWords, type CallPanelWords, type CallShown } from '../../../../../../src/report/pages/application/map/panel/call-panel-reading';
import { chainLineOf } from '../../../../../../src/report/pages/application/map/panel/call-details-view';

const callWords: CallPanelWords = {
  flow: 'What the call sets off',
  reliability: 'Reliability:',
  method: 'Joined by',
  sent: 'Sent by {service}',
  answered: 'Answered {status}',
  answeredUnknown: 'Answer status unknown',
  noBody: 'No body',
  noResponse: 'No response recorded',
  servedFile: 'File {name} · {type} · {size} bytes',
  sampleTitle: 'In “{scenario}”',
  nthCall: 'call {n}',
};

const reservations: CallShown = {
  title: 'orders → inventory',
  caller: 'orders',
  said: ['orders calls inventory over HTTP.', 'Its routes are those of inventory.'],
  proof: { level: 'route', reliability: 'route', method: 'played routes', said: 'POST /reservations, GET /stock: 2 routes' },
  routes: [
    { text: 'GET /stock · 4 calls 2 scenarios', samples: [], verdict: 'played' },
    { text: 'DELETE /reservations/:id never called', samples: [], verdict: 'unplayed', neverCalled: true },
    {
      text: 'POST /reservations · 2 calls 1 scenario',
      samples: [
        { scenario: 'Reserves the stock', url: 'http://inventory/reservations', body: '{"sku":"A1","lines":[{"qty":2}]}', status: 201, response: 'created' },
        { scenario: 'Reserves the stock', url: 'http://inventory/reservations' },
      ],
    },
  ],
  flow: [
    { arrow: 0, route: 'GET /stock', depth: 0, text: 'orders → inventory · GET /stock' },
    { arrow: 0, route: 'POST /reservations', depth: 0, text: 'orders → inventory · POST /reservations' },
    { event: { fromService: 'inventory', toService: 'shipping', eventId: 'StockReserved' }, depth: 1, text: 'inventory → shipping · StockReserved — prepare parcel' },
    { arrow: 2, route: 'POST /labels', depth: 2, text: 'shipping → carrier · POST /labels' },
  ],
};

describe("an HTTP arrow's panel", () => {
  it('tells its proof, its routes, the requests of its only recorded route and its whole flow, numbered, when nothing is chosen', () => {
    expect(callPanelOf(reservations, { entry: null, chosen: null, samplesRoute: null }, callWords)).toEqual({
  title: 'orders → inventory',
  said: ['orders calls inventory over HTTP.', 'Its routes are those of inventory.'],
  proof: { label: 'Reliability:', level: 'route', reliability: 'route', method: 'Joined by played routes', said: 'POST /reservations, GET /stock: 2 routes' },
  routes: [
    { text: 'GET /stock · 4 calls 2 scenarios', verdict: 'played', button: null },
    { text: 'DELETE /reservations/:id never called', verdict: 'unplayed never', button: null },
    { text: 'POST /reservations · 2 calls 1 scenario', verdict: '', button: { picked: true } },
  ],
  samples: [
    {
      title: 'In “Reserves the stock” · 201 · call 1',
      open: false,
      sent: {
        label: 'Sent by orders',
        caption: 'http://inventory/reservations',
        lines: [
          { text: '{' },
          { text: '  "sku": "A1",' },
          { text: '  "lines": [' },
          { text: '    {' },
          { text: '      "qty": 2' },
          { text: '    }' },
          { text: '  ]' },
          { text: '}' },
        ],
        none: null,
      },
      answered: { label: 'Answered 201', caption: null, lines: [{ text: 'created' }], none: null },
    },
    {
      title: 'In “Reserves the stock” · call 2',
      open: false,
      sent: { label: 'Sent by orders', caption: 'http://inventory/reservations', lines: null, none: 'No body' },
      answered: { label: 'Answer status unknown', caption: null, lines: null, none: 'No response recorded' },
    },
  ],
  flow: {
    title: 'What the call sets off',
    steps: [
      { text: 'orders → inventory · GET /stock', depth: 0, mark: { numbered: 1 } },
      { text: 'orders → inventory · POST /reservations', depth: 0, mark: { numbered: 2 } },
      { text: 'inventory → shipping · StockReserved — prepare parcel', depth: 1, mark: { numbered: 3 } },
      { text: 'shipping → carrier · POST /labels', depth: 2, mark: { numbered: 4 } },
    ],
  },
});
  });

  it('says a response a file gave by the file, never as no response', () => {
    const thumbnails: CallShown = {
      ...reservations,
      routes: [
        {
          text: 'GET /thumbnails/:id · 1 call 1 scenario',
          verdict: 'played',
          samples: [{ scenario: 'Shows a photo', url: 'http://photos/thumbnails/7', status: 200, responseFile: { name: 'fixtures/beach.jpg', contentType: 'image/jpeg', size: 48213 } }],
        },
      ],
    };
    const panel = callPanelOf(thumbnails, { entry: null, chosen: null, samplesRoute: 0 }, callWords);
    expect(panel.samples[0]?.answered).toEqual({ label: 'Answered 200', caption: null, lines: [{ text: 'File fixtures/beach.jpg · image/jpeg · 48213 bytes' }], none: null });
  });

  it('lights the steps under the routes the scenario shown called, and tells no request once the route is folded', () => {
    const entry = { call: 0, scenario: { routes: ['POST /reservations'] } };
    expect(callPanelOf(reservations, { entry, chosen: null, samplesRoute: -1 }, callWords)).toEqual({
  title: 'orders → inventory',
  said: ['orders calls inventory over HTTP.', 'Its routes are those of inventory.'],
  proof: { label: 'Reliability:', level: 'route', reliability: 'route', method: 'Joined by played routes', said: 'POST /reservations, GET /stock: 2 routes' },
  routes: [
    { text: 'GET /stock · 4 calls 2 scenarios', verdict: 'played', button: null },
    { text: 'DELETE /reservations/:id never called', verdict: 'unplayed never', button: null },
    { text: 'POST /reservations · 2 calls 1 scenario', verdict: '', button: { picked: false } },
  ],
  samples: [],
  flow: {
    title: 'What the call sets off',
    steps: [
      { text: 'orders → inventory · GET /stock', depth: 0, mark: 'dim' },
      { text: 'orders → inventory · POST /reservations', depth: 0, mark: { lit: 1 } },
      { text: 'inventory → shipping · StockReserved — prepare parcel', depth: 1, mark: { lit: 2 } },
      { text: 'shipping → carrier · POST /labels', depth: 2, mark: { lit: 3 } },
    ],
  },
});
  });

  it('tells no proof and no flow when the flow is only its own routes, and opens a lone request', () => {
    const outside: CallShown = {
      title: 'carrier',
      caller: 'shipping',
      said: ['shipping calls carrier, outside the application.'],
      routes: [
        { text: 'POST /labels · 1 call 1 scenario', samples: [{ scenario: 'Ships a parcel', url: 'http://carrier/labels', body: 'plain text', response: '{"id":7}' }] },
        { text: 'GET /labels/:id', samples: [] },
      ],
      flow: [{ arrow: 3, route: 'POST /labels', depth: 0, text: 'shipping → carrier · POST /labels' }],
    };
    expect(callPanelOf(outside, { entry: null, chosen: { arrow: 3, route: 'POST /labels' }, samplesRoute: 0 }, callWords)).toEqual({
  title: 'carrier',
  said: ['shipping calls carrier, outside the application.'],
  proof: null,
  routes: [
    { text: 'POST /labels · 1 call 1 scenario', verdict: '', button: { picked: true } },
    { text: 'GET /labels/:id', verdict: '', button: null },
  ],
  samples: [
    {
      title: 'In “Ships a parcel”',
      open: true,
      sent: { label: 'Sent by shipping', caption: 'http://carrier/labels', lines: [{ text: 'plain text' }], none: null },
      answered: { label: 'Answer status unknown', caption: null, lines: [{ text: '{' }, { text: '  "id": 7' }, { text: '}' }], none: null },
    },
  ],
  flow: null,
});
  });
});

describe('a message of the panel', () => {
  it('rewrites a JSON message two spaces deep, each line with the field in question it bears', () => {
    expect(panelPayloadOf('Published by orders', '{"order":{"id":7,"total":null},"lines":[{"sku":"A1"}]}', 'Nothing published', ['total', 'lines.sku'], 'http://shipping/parcels')).toEqual({
  label: 'Published by orders',
  caption: 'http://shipping/parcels',
  lines: [
    { text: '{' },
    { text: '  "order": {' },
    { text: '    "id": 7,' },
    { text: '    "total": null', path: 'total' },
    { text: '  },' },
    { text: '  "lines": [' },
    { text: '    {' },
    { text: '      "sku": "A1"', path: 'lines.sku' },
    { text: '    }' },
    { text: '  ]' },
    { text: '}' },
  ],
  none: null,
});
  });

  it('says there is none, without lines, when there is no message', () => {
    expect(panelPayloadOf('Received by shipping', undefined, 'Nothing received', ['total'])).toEqual({ label: 'Received by shipping', caption: null, lines: null, none: 'Nothing received' });
  });
});

const scenarioWords: ArrowScenariosWords = {
  noCaller: 'No scenario of the caller made these calls.',
  scenario: 'Scenario',
  failed: 'failed',
  passed: 'passed',
  openBox: 'Open its Box',
  otherOne: '1 other scenario',
  otherMany: '{count} other scenarios',
  filter: 'Filter the scenarios',
  unreceived: 'no tested receiver',
};
const marks = { orders: { letters: 'OR', hue: 60 }, shipping: { letters: 'SH', hue: 120 }, storefront: { letters: 'SF', hue: 209 } };
const calls = [{ title: 'orders → inventory' }, { title: 'storefront → orders' }];
const confirmed = { eventId: 'OrderConfirmed', line: [{ mark: marks.orders }, { text: ' → ' }, { mark: marks.shipping }], events: ['OrderConfirmed', 'ParcelShipped'] };
const archived = { eventId: 'OrderArchived', loose: true, line: [{ mark: marks.orders }], events: ['OrderArchived'] };
const chainEntry = (chain: ArrowEntry['chain'], title: string, status?: string): ArrowEntry => ({
  id: `orders|${title}|${chain!.eventId}`,
  scenario: { service: 'orders', title, ...(status === undefined ? {} : { status }) },
  chain,
});
const callEntry = (call: number, service: string, title: string, status?: string): ArrowEntry => ({
  id: `${service}|${title}|call${call}`,
  scenario: { service, title, ...(status === undefined ? {} : { status }) },
  call,
});

describe("the scenarios under an arrow's title", () => {
  it('says nothing under an event arrow no scenario takes, and that nobody made the calls of an HTTP one', () => {
    const state = { current: null, filter: '', othersOpen: false };
    expect([
      arrowScenariosOf([], { ...state, edge: true }, { calls, marks }, scenarioWords),
      arrowScenariosOf([], { ...state, edge: false }, { calls, marks }, scenarioWords),
    ]).toEqual([
  { noCaller: null, shown: null, others: null },
  { noCaller: 'No scenario of the caller made these calls.', shown: null, others: null },
]);
  });

  it('shows the scenario chosen and, folded, the one other', () => {
    const entries = [callEntry(1, 'storefront', 'Places an order', 'passed'), callEntry(1, 'storefront', 'Pays twice', 'failed')];
    expect(arrowScenariosOf(entries, { current: entries[1]!.id, filter: '', othersOpen: false, edge: false }, { calls, marks }, scenarioWords)).toEqual({
  noCaller: null,
  shown: {
    label: 'Scenario',
    mark: { letters: 'SF', hue: 209 },
    title: 'Pays twice',
    service: 'storefront',
    status: { text: 'failed', failed: true },
    open: 'Open its Box',
  },
  others: {
    summary: '1 other scenario',
    open: false,
    filter: null,
    list: [
      { group: { title: 'storefront → orders', http: true, loose: false, line: null, unreceived: null } },
      { scenario: { id: 'storefront|Places an order|call1', on: false, mark: { letters: 'SF', hue: 209 }, title: 'Places an order', service: 'storefront', dot: '' } },
      { scenario: { id: 'storefront|Pays twice|call1', on: true, mark: { letters: 'SF', hue: 209 }, title: 'Pays twice', service: 'storefront', dot: 'fail' } },
    ],
  },
});
  });

  it('offers the filter beyond ten scenarios and lists those it keeps, a heading at each change of chain or arrow', () => {
    const entries = [
      chainEntry(confirmed, 'Confirms an order', 'passed'),
      chainEntry(confirmed, 'Refunds a parcel'),
      chainEntry(confirmed, 'Ships the parcel', 'failed'),
      chainEntry(archived, 'Archives an old order', 'passed'),
      chainEntry(archived, 'Refunds then archives'),
      callEntry(0, 'orders', 'Refunds the stock', 'passed'),
      callEntry(0, 'orders', 'Reserves the stock', 'passed'),
      callEntry(1, 'storefront', 'Refund asked by the shopper', 'failed'),
      callEntry(1, 'storefront', 'Places an order', 'passed'),
      callEntry(0, 'orders', 'Refund twice', 'passed'),
      callEntry(1, 'storefront', 'Browses', 'passed'),
    ];
    expect(arrowScenariosOf(entries, { current: entries[0]!.id, filter: 'REFUND', othersOpen: true, edge: true }, { calls, marks }, scenarioWords)).toEqual({
  noCaller: null,
  shown: {
    label: 'Scenario',
    mark: { letters: 'OR', hue: 60 },
    title: 'Confirms an order',
    service: 'orders',
    status: { text: 'passed', failed: false },
    open: 'Open its Box',
  },
  others: {
    summary: '10 other scenarios',
    open: true,
    filter: { placeholder: 'Filter the scenarios', value: 'REFUND' },
    list: [
      { group: { title: 'OrderConfirmed', http: false, loose: false, line: [{ mark: { letters: 'OR', hue: 60 } }, { text: ' → ' }, { mark: { letters: 'SH', hue: 120 } }], unreceived: null } },
      { scenario: { id: 'orders|Refunds a parcel|OrderConfirmed', on: false, mark: { letters: 'OR', hue: 60 }, title: 'Refunds a parcel', service: 'orders', dot: 'none' } },
      { group: { title: 'OrderArchived', http: false, loose: true, line: [{ mark: { letters: 'OR', hue: 60 } }], unreceived: 'no tested receiver' } },
      { scenario: { id: 'orders|Refunds then archives|OrderArchived', on: false, mark: { letters: 'OR', hue: 60 }, title: 'Refunds then archives', service: 'orders', dot: 'none' } },
      { group: { title: 'orders → inventory', http: true, loose: false, line: null, unreceived: null } },
      { scenario: { id: 'orders|Refunds the stock|call0', on: false, mark: { letters: 'OR', hue: 60 }, title: 'Refunds the stock', service: 'orders', dot: '' } },
      { group: { title: 'storefront → orders', http: true, loose: false, line: null, unreceived: null } },
      { scenario: { id: 'storefront|Refund asked by the shopper|call1', on: false, mark: { letters: 'SF', hue: 209 }, title: 'Refund asked by the shopper', service: 'storefront', dot: 'fail' } },
      { group: { title: 'orders → inventory', http: true, loose: false, line: null, unreceived: null } },
      { scenario: { id: 'orders|Refund twice|call0', on: false, mark: { letters: 'OR', hue: 60 }, title: 'Refund twice', service: 'orders', dot: '' } },
    ],
  },
});
  });

  it('shows a chain of events in any filter when one of its events matches', () => {
    const entries = [chainEntry(confirmed, 'Confirms an order', 'passed'), chainEntry(archived, 'Archives an old order')];
    const many = Array.from({ length: 10 }, (_, at) => callEntry(1, 'storefront', `Browse ${at}`));
    expect(arrowScenariosOf([...entries, ...many], { current: entries[1]!.id, filter: 'parcelship', othersOpen: false, edge: true }, { calls, marks }, scenarioWords).others).toEqual({
  summary: '11 other scenarios',
  open: false,
  filter: { placeholder: 'Filter the scenarios', value: 'parcelship' },
  list: [
    { group: { title: 'OrderConfirmed', http: false, loose: false, line: [{ mark: { letters: 'OR', hue: 60 } }, { text: ' → ' }, { mark: { letters: 'SH', hue: 120 } }], unreceived: null } },
    { scenario: { id: 'orders|Confirms an order|OrderConfirmed', on: false, mark: { letters: 'OR', hue: 60 }, title: 'Confirms an order', service: 'orders', dot: '' } },
  ],
});
  });
});

describe("the line of a chain", () => {
  it('draws each service by its mark when the map knows it, by its name otherwise, joined by arrows and braces', () => {
    const shape = {
      service: 'orders',
      onward: [
        { service: 'billing', onward: [], cycle: true as const },
        { service: 'shipping', onward: [{ service: 'storefront', onward: [] }] },
      ],
    };
    const known = new Map([
      ['orders', { letters: 'OR', hue: 60 }],
      ['shipping', { letters: 'SH', hue: 120 }],
    ]);
    expect([chainLineOf(shape, known), chainLineOf({ service: 'ledger', onward: [] }, known)]).toEqual([
  [
    { mark: { letters: 'OR', hue: 60 } },
    { text: ' → {' },
    { text: 'billing' },
    { text: ' ↺, ' },
    { mark: { letters: 'SH', hue: 120 } },
    { text: ' → ' },
    { text: 'storefront' },
    { text: '}' },
  ],
  [{ text: 'ledger' }],
]);
  });
});
