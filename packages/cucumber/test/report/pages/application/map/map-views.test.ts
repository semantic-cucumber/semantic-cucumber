import { describe, expect, it } from 'vitest';
import type { ApplicationExchanges } from '../../../../../src/model/judgements/application/application-exchanges';
import { readFileSync } from 'node:fs';
import { textsInEnglish } from '../../../texts-in-english';
import { callDetailsOf, causeDetailsOf, incomingDetailsOf, uncalledDetailsOf } from '../../../../../src/report/pages/application/map/panel/call-details-view';
import { eventProofOf } from '../../../../../src/report/pages/application/map/panel/event-proof-view';
import { holeListOf } from '../../../../../src/report/pages/application/map/panel/hole-list-view';
import { mapElementsOf } from '../../../../../src/report/pages/application/map/map-elements';
import { mapLegendOf, mapButtonsOf, mapFlagListsOf, serviceBoxWordsOf } from '../../../../../src/report/pages/application/map/application-map-screen-view';
import type { ArrowProof } from '../../../../../src/model/judgements/application/arrow-proof';
import type { PlacedBox } from '../../../../../src/report/pages/application/map/drawing/exchange-geometry';
import type { ExpectedRoute } from '../../../../../src/model/judgements/application/http-links';

/** The map's gestures, which read the elements of its drawing. */
const MAP_SOURCES = [
  'gestures/map-gestures.ts',
  'gestures/map-lighting.ts',
  'gestures/map-viewport.ts',
  'gestures/use-map-gestures.ts',
  'MapSection.tsx',
  'panel/MapPanel.tsx',
  'panel/MapPanelParts.tsx',
];

const route = (system: string, written: string, calls?: ExpectedRoute['calls']): ExpectedRoute => ({
  system,
  method: written.split(' ')[0]!,
  path: written.split(' ')[1]!,
  ...(calls === undefined ? {} : { calls }),
});
const service = (name: string, measured = true) => ({ name, measured, emits: 0, receives: 0 });
const sample = { scenario: 'Reserves the stock', url: 'http://inventory/reservations', body: '{"sku":"A1"}', status: 201, response: '{"id":7}' };

const shop: ApplicationExchanges = {
  services: [
    { ...service('storefront'), front: true as const },
    service('orders'),
    service('catalog'),
    service('inventory'),
    service('shipping'),
    service('customers'),
    service('ledger', false),
  ],
  edges: [
    { eventId: 'OrderConfirmed', fromService: 'orders', toService: 'shipping', toScenarios: 2 },
    { eventId: 'ParcelShipped', fromService: 'shipping', toService: 'storefront', toScenarios: 1 },
  ],
  loose: [{ eventId: 'OrderArchived', fromService: 'orders' }],
  incoming: [
    { toService: 'inventory', producer: 'warehouse', eventIds: ['StockCounted', 'StockLost'] },
    { toService: 'shipping', producer: 'orders', eventIds: ['OrderRefunded'] },
    { toService: 'storefront', eventIds: ['NewsletterAsked'] },
  ],
  http: {
    links: [
      {
        fromService: 'orders',
        toService: 'catalog',
        routes: [
          route('catalog', 'GET /products/:sku', { count: 3, scenarios: ['a.feature:2|a', 'b.feature:4|b'] }),
          route('catalog', 'GET /categories', { count: 0, scenarios: [] }),
        ],
        suspect: false,
        unplayed: [route('catalog', 'GET /categories')],
      },
      {
        fromService: 'orders',
        toService: 'inventory',
        routes: [route('inventory', 'POST /reservations', { count: 1, scenarios: ['c.feature:6|c'], samples: [sample] }), route('inventory', 'POST /releases')],
        suspect: false,
        unmeasured: { routes: [route('inventory', 'POST /releases')], why: { cause: 'partialRun', played: 4, total: 9 } },
      },
      { fromService: 'shipping', toService: 'customers', routes: [route('platform', 'GET /health')], suspect: true, unplayed: [] },
      { fromService: 'storefront', toService: 'orders', routes: [route('orders', 'POST /orders'), route('payments', 'POST /payments')], suspect: false },
    ],
    outside: [
      { fromService: 'shipping', system: 'carrier', routes: [route('carrier', 'POST /labels')], sure: true },
      { fromService: 'orders', system: 'mailer', routes: [route('mailer', 'POST /mails')], sure: false },
    ],
    ambiguous: [
      { fromService: 'storefront', route: route('platform', 'GET /status'), servers: ['catalog', 'customers'] },
      { fromService: 'storefront', route: route('platform', 'GET /version'), servers: ['customers', 'inventory'] },
    ],
    spread: [
      { fromService: 'storefront', system: 'payments', toServices: ['orders', 'ledger'] },
      { fromService: 'orders', system: 'payments', toServices: ['orders', 'ledger'] },
    ],
    flows: [
      [],
      [
        { arrow: 1, route: route('inventory', 'POST /reservations'), useCases: ['reserve stock'], depth: 0 },
        { fromService: 'inventory', toService: 'shipping', eventId: 'StockReserved', useCases: ['prepare parcel', 'notify'], depth: 1 },
        { arrow: 4, route: route('carrier', 'POST /labels'), useCases: [], depth: 2 },
      ],
    ],
    causes: [
      [
        [
          { arrow: 3, route: route('orders', 'POST /orders'), useCases: ['place order'], depth: 0 },
          { fromService: 'orders', toService: 'shipping', eventId: 'OrderConfirmed', useCases: [], depth: 1 },
        ],
        [{ fromService: 'orders', toService: 'shipping', eventId: 'OrderConfirmed', useCases: [], depth: 0 }],
      ],
      [[{ fromService: 'shipping', toService: 'storefront', eventId: 'ParcelShipped', useCases: [], depth: 0 }]],
    ],
    uncalled: [
      {
        toService: 'customers',
        routes: [
          {
            method: 'POST',
            path: '/customers/{id}/erase',
            scenarios: ['erase.feature:3|Erases a customer', 'erase.feature:9|Erases a customer', 'erase.feature:15|Keeps the invoices'],
          },
          { method: 'GET', path: '/customers', scenarios: [] },
        ],
      },
    ],
  },
};

describe('the panel of each HTTP arrow', () => {
  it('tells each arrow in the order the map draws them, its routes and the flow a call along it starts', () => {
    expect(textsInEnglish(callDetailsOf(shop))).toEqual([
      {
        title: 'orders → catalog',
        caller: 'orders',
        said: ['The tests of orders call these routes, which it expects of catalog; catalog serves them.'],
        proof: {
          level: 'unplayed',
          reliability: 'weak',
          method: 'routes called and declared by the called service, not all played by its tests',
          said: "catalog declares this route orders calls, but none of its tests plays it: GET /categories. The link rests on the API's declaration; no test of catalog validates it.",
        },
        routes: [
          { text: 'GET /products/:sku · 3 calls in 2 scenarios', samples: [], verdict: 'played' },
          { text: 'GET /categories · never called during the run', samples: [], verdict: 'unplayed', neverCalled: true },
        ],
        loose: false,
        flow: [],
      },
      {
        title: 'orders → inventory',
        caller: 'orders',
        said: ['The tests of orders call these routes, which it expects of inventory; inventory serves them.'],
        proof: {
          level: 'unmeasured',
          reliability: 'not measured',
          method: 'routes called and declared by the called service, but its last run was partial or did not observe the routes its tests call (its address is missing from back({ baseUrl }))',
          said: 'inventory declares this route orders calls: POST /releases. Its last run played only 4 of its 9 scenarios, and those do not play it: the others may. Run the whole suite of inventory again.',
        },
        routes: [
          {
            text: 'POST /reservations · 1 call in 1 scenario',
            samples: [{ scenario: 'Reserves the stock', url: 'http://inventory/reservations', body: '{"sku":"A1"}', status: 201, response: '{"id":7}' }],
          },
          { text: 'POST /releases', samples: [], verdict: 'unmeasured' },
        ],
        loose: false,
        flow: [
          { arrow: 1, depth: 0, route: 'POST /reservations', text: 'orders → inventory · POST /reservations · use case "reserve stock"' },
          {
            event: { fromService: 'inventory', toService: 'shipping', eventId: 'StockReserved' },
            depth: 1,
            text: 'inventory → shipping · StockReserved · use case "prepare parcel, notify"',
          },
          { arrow: 4, depth: 2, route: 'POST /labels', text: 'shipping → carrier · POST /labels' },
        ],
      },
      {
        title: 'shipping → customers',
        caller: 'shipping',
        said: [
          'The tests of shipping call these routes, which it expects of platform; customers serves them.',
          'Only generic routes: customers may serve them by coincidence, without shipping depending on it.',
        ],
        proof: {
          level: 'route',
          reliability: 'medium',
          method: 'routes called, declared and played by the called service',
          said: 'shipping calls these routes in its tests, customers declares them and its tests play them; the bodies sent are not compared yet with those the scenarios of customers receive.',
        },
        routes: [{ text: 'GET /health', samples: [], verdict: 'played' }],
        loose: true,
        flow: [],
      },
      {
        title: 'storefront → orders',
        caller: 'storefront',
        said: [
          'The tests of storefront call these routes, which it expects of orders, payments; orders serves them.',
          'The routes of payments are served by several services (orders, ledger): payments is most likely a single entry point spreading them, such as an API gateway.',
        ],
        proof: {
          level: 'route',
          reliability: 'medium',
          method: 'routes called and served',
          said: 'storefront calls these routes in its tests and orders serves them; the bodies sent are not compared yet with those the scenarios of orders receive.',
        },
        routes: [
          { text: 'POST /orders', samples: [] },
          { text: 'POST /payments', samples: [] },
        ],
        loose: false,
        flow: [],
      },
      {
        title: 'carrier',
        caller: 'shipping',
        said: ['shipping calls carrier on these routes; no service of the application serves them: an external API.'],
        routes: [{ text: 'POST /labels', samples: [] }],
        loose: true,
        flow: [],
      },
      {
        title: 'mailer',
        caller: 'orders',
        said: ['orders calls mailer on these routes; none of the services that publish their routes serves them. One that does not publish its own may.'],
        routes: [{ text: 'POST /mails', samples: [] }],
        loose: true,
        flow: [],
      },
      {
        title: 'storefront → ?',
        caller: 'storefront',
        said: ['storefront calls these routes; catalog, customers, inventory all serve them, and nothing tells which one the call reaches: the map cannot draw the arrow.'],
        routes: [
          { text: 'GET /status', samples: [] },
          { text: 'GET /version', samples: [] },
        ],
        loose: true,
        flow: [],
      },
    ]);
  });
});

describe('what leads to a message arrow', () => {
  it('keeps the paths of more than one step, by the arrow they lead to', () => {
    expect(textsInEnglish(causeDetailsOf(shop))).toEqual({
      'orders|OrderConfirmed|shipping': [
        [
          { arrow: 3, depth: 0, route: 'POST /orders', text: 'storefront → orders · POST /orders · use case "place order"' },
          { event: { fromService: 'orders', toService: 'shipping', eventId: 'OrderConfirmed' }, depth: 1, text: 'orders → shipping · OrderConfirmed' },
        ],
      ],
    });
  });
});

describe('the panel of an arrow from outside', () => {
  it('says what arrives, from which declared emitter, and that a front gets it by push', () => {
    expect(textsInEnglish(incomingDetailsOf(shop))).toEqual([
      {
        title: 'warehouse → inventory',
        said: [
          'inventory receives these messages; no service of the application emits them in its tests.',
          'Their emitter, as inventory declares it: warehouse; no service of the application bears that name.',
        ],
        eventIds: ['StockCounted', 'StockLost'],
      },
      {
        title: 'orders → shipping',
        said: [
          'shipping receives these messages; no service of the application emits them in its tests.',
          'Their emitter, as shipping declares it: orders, a service of the application none of whose tests emits them.',
        ],
        eventIds: ['OrderRefunded'],
      },
      {
        title: '? → storefront',
        said: [
          'storefront receives these messages; no service of the application emits them in its tests.',
          'storefront declares no emitter for them.',
          'storefront is a front: they reach it by push, never from a bus.',
        ],
        eventIds: ['NewsletterAsked'],
      },
    ]);
  });
});

describe('the panel of an unknown caller', () => {
  it('lists each route the service plays for a service, and its scenarios by title, a repeated title said once', () => {
    expect(textsInEnglish(uncalledDetailsOf(shop))).toEqual([
      {
        title: '? → customers',
        said: [
          'customers plays these routes in its tests with a service as its actor. No service of the application calls them in its tests.',
          'Their caller may be outside the application, or not tested yet.',
        ],
        routes: [
          { route: 'POST /customers/{id}/erase', scenarios: ['Erases a customer ×2', 'Keeps the invoices'] },
          { route: 'GET /customers', scenarios: [] },
        ],
      },
    ]);
  });
});

const proofOf = (level: ArrowProof['level'], receivers: ArrowProof['receivers'], missing?: ArrowProof['missing']): ArrowProof => ({
  fromService: 'orders',
  toService: 'shipping',
  eventId: 'OrderConfirmed',
  level,
  deciding: [],
  receivers,
  ...(missing === undefined ? {} : { missing }),
});

describe('the proof of a message arrow', () => {
  it('groups the scenarios of the receiver by use case, each with what it was fed and its differences', () => {
    const proof = proofOf('content', [
      {
        title: 'Ships an order',
        useCases: ['prepare parcel'],
        status: 'hypothetical',
        mismatches: [{ kind: 'missing', path: 'order.lines', expected: 'array' }],
        received: '{"order":{}}',
        nearest: '{"order":{"lines":[]}}',
      },
      { title: 'Ships a gift', useCases: ['prepare parcel', 'wrap'], status: 'credible', mismatches: [], step: 'given' },
      { title: 'Ships twice', useCases: ['prepare parcel'], status: 'credible', mismatches: [] },
      {
        title: 'Ships nothing',
        useCases: ['prepare parcel', 'wrap'],
        status: 'unjudged',
        mismatches: [
          { kind: 'type', path: 'order.note', expected: 'null', received: 'string' },
          { kind: 'type', path: 'order.total', expected: 'number', received: 'null' },
          { kind: 'value', path: 'order.status', expected: '"PAID"', received: '"DRAFT"' },
        ],
        step: 'when',
      },
    ]);

    expect(textsInEnglish(eventProofOf(proof))).toEqual({
      level: 'content',
      reliability: 'good',
      method: 'name and content of the messages',
      said: '2 scenarios of shipping out of 4 receive a message shaped like what orders publishes in its tests (same fields, same types): the message stands a good chance of being handled by the use cases of shipping that receive it. The two suites are still played apart.',
      groups: [
        {
          useCase: 'prepare parcel',
          credible: true,
          scenarios: [
            {
              index: 0,
              title: 'Ships an order',
              status: 'hypothetical',
              note: '',
              differences: [{ path: 'order.lines', said: 'order.lines missing, which orders always sends' }],
              received: '{"order":{}}',
              nearest: '{"order":{"lines":[]}}',
              differs: ['order.lines'],
            },
            {
              index: 1,
              title: 'Ships twice',
              status: 'credible',
              note: 'receives a message shaped like those orders publishes',
              differences: [],
              differs: [],
            },
          ],
        },
        {
          useCase: 'prepare parcel + wrap',
          credible: true,
          scenarios: [
            {
              index: 2,
              title: 'Ships a gift',
              status: 'credible',
              note: 'receives a message shaped like those orders publishes · sent in a Given, to prepare the scenario',
              differences: [],
              differs: [],
            },
            {
              index: 3,
              title: 'Ships nothing',
              status: 'unjudged',
              note: 'no message recorded for this scenario · sent in a When, to prepare the scenario',
              differences: [
                { path: 'order.note', said: 'order.note: string here, null at orders — this scenario does not test the null case orders publishes' },
                { path: 'order.total', said: 'order.total: null here, number at orders — this scenario tests a null case orders does not publish' },
                { path: 'order.status', said: 'order.status is "DRAFT"; orders sends "PAID"' },
              ],
              differs: ['order.note', 'order.total', 'order.status'],
            },
          ],
        },
      ],
    });
  });

  it('says how far an arrow is joined when its content does not tell', () => {
    expect([proofOf('name', []), proofOf('unjudged', [], 'published'), proofOf('unjudged', [], 'received')].map((proof) => textsInEnglish(eventProofOf(proof)))).toEqual([
      {
        level: 'name',
        reliability: 'weak',
        method: 'message name only',
        said: "No scenario of shipping receives a message shaped like what orders publishes in its tests: the link rests on the message's name alone.",
        groups: [],
      },
      {
        level: 'unjudged',
        reliability: 'unknown',
        method: 'message name only',
        said: "orders did not publish this message in its last run: nothing to compare, the link rests on the message's name alone.",
        groups: [],
      },
      {
        level: 'unjudged',
        reliability: 'unknown',
        method: 'message name only',
        said: "No scenario of shipping has a message recorded in its last run, perhaps older than its scenarios: nothing to compare, the link rests on the message's name alone.",
        groups: [],
      },
    ]);
  });
});

describe('a message arrow the run of its emitter attributes to no use case', () => {
  // None of its scenarios checks the event, which listing them all would hide.
  it('says in how many scenarios the emitter sends it unattributed to a use case, and that no scenario checks it', () => {
    const view = textsInEnglish(eventProofOf({ ...proofOf('name', []), unattributed: 12 })) as { readonly unattributed?: string };

    expect(view.unattributed).toBe('orders sends this message in 12 scenarios, without the run being able to attribute it to a use case. No scenario checks it.');
  });
});

describe('the holes of the map', () => {
  it('lists the holes by kind, each with its line and the arrow a click on it lights', () => {
    expect(textsInEnglish(holeListOf(shop))).toEqual([
      {
        heading: 'Messages emitted with no tested receiver · 1',
        holes: [{ line: 'OrderArchived ← orders', kind: 'unreceivedEvent', nature: 'event', from: 'orders', event: 'OrderArchived' }],
      },
      {
        heading: "Routes called, never played by the called service's tests · 1",
        holes: [{ line: 'GET /categories · orders → catalog', kind: 'unplayedRoute', nature: 'http', call: 0, route: 'GET /categories' }],
      },
      {
        heading: "Routes called of which nobody knows whether the called service's tests play them, since its last run was partial or did not observe the routes its tests call (its address is missing from back({ baseUrl })) · 1",
        holes: [
          {
            line: 'POST /releases · orders → inventory — partial run, 4 of 9 scenarios: run the whole suite of inventory again',
            kind: 'unmeasuredRoute',
            nature: 'http',
            call: 1,
            route: 'POST /releases',
          },
        ],
      },
      {
        heading: 'Routes played for a service, with no tested caller · 2',
        holes: [
          { line: 'POST /customers/{id}/erase → customers', kind: 'uncalledRoute', nature: 'http', uncalled: 0 },
          { line: 'GET /customers → customers', kind: 'uncalledRoute', nature: 'http', uncalled: 0 },
        ],
      },
    ]);
  });
});

describe('the key of the map', () => {
  it('explains what the map draws, each entry with the nature of link it belongs to', () => {
    const partnered: ApplicationExchanges = { ...shop, services: [...shop.services, { ...service('billing'), partner: { application: 'Finance' } }] };

    expect(textsInEnglish(mapLegendOf(partnered, [proofOf('name', [])]))).toEqual([
      { mark: 'edge', text: 'a message published in the tests of a service, received in those of another', kind: 'event' },
      { mark: 'loose', text: 'emitted, no receiver tested in the application', kind: 'event' },
      { mark: 'incoming', text: 'message received without a tested emitter in the application', kind: 'event' },
      { mark: 'call', text: 'a route called in the tests of a service, served by another', kind: 'http' },
      { mark: 'suspect', text: 'carries only a generic route (health, status…): maybe a coincidence', kind: 'http' },
      { mark: 'outside', text: 'an HTTP call no service of the application serves: an external API', kind: 'http' },
      { mark: 'ambiguous', text: 'HTTP call several services serve: the map cannot tell which one it reaches', kind: 'http' },
      { mark: 'uncalled', text: 'a route a service plays for another service, with no tested caller in the application', kind: 'http' },
      { mark: 'neverCalled', text: 'a route never called during the run, greyed and named after the others', kind: 'http' },
      { mark: 'unmeasuredCall', text: "a route of which nobody knows whether the called service's tests play it, for want of a measure in its last run", kind: 'http' },
      { mark: 'partner', text: "a project outside the application that exchanges with it, under its own application's name" },
      { mark: 'unmeasured', text: 'a service without a run: nothing to join yet' },
      { mark: 'unproven', text: "link made by the message's name alone, since no scenario of the receiver receives a message shaped like those the emitter publishes" },
    ]);
  });

  it('explains nothing the map does not draw', () => {
    const bare: ApplicationExchanges = {
      services: [service('orders'), service('shipping')],
      edges: [{ eventId: 'OrderConfirmed', fromService: 'orders', toService: 'shipping', toScenarios: 1 }],
      loose: [],
    };

    expect(textsInEnglish(mapLegendOf(bare, [proofOf('content', [])]))).toEqual([
      { mark: 'edge', text: 'a message published in the tests of a service, received in those of another', kind: 'event' },
    ]);
  });
});

describe('what the map cannot draw, and the buttons above it', () => {
  it('lists the routes several services serve, then the external APIs named like a service', () => {
    const named: ApplicationExchanges = {
      ...shop,
      http: {
        ...shop.http!,
        outside: [...shop.http!.outside, { fromService: 'storefront', system: 'catalog', routes: [route('catalog', 'GET /search'), route('catalog', 'GET /suggest')], sure: true }],
      },
    };

    expect(textsInEnglish(mapFlagListsOf(named))).toEqual([
      {
        title: 'Routes several services serve',
        lines: [
          'GET /status, which storefront expects of platform, is served by catalog, customers: no arrow carries it.',
          'GET /version, which storefront expects of platform, is served by customers, inventory: no arrow carries it.',
        ],
      },
      {
        title: 'Calls to a service of the application the map does not link',
        lines: [
          'storefront calls catalog, a service of the application, on routes it does not serve as they are (GET /search, GET /suggest): a prefix in front of its routes? a mount point to declare?',
        ],
      },
    ]);
  });

  it('counts the flags and the holes, and offers the choice of nature only to a map with both', () => {
    const eventsOnly: ApplicationExchanges = { services: [service('orders')], edges: [], loose: [{ eventId: 'OrderArchived', fromService: 'orders' }] };

    expect([mapButtonsOf(shop), mapButtonsOf(eventsOnly)]).toEqual([
      { flags: 2, holes: 5, kinds: true },
      { flags: 0, holes: 1, kinds: false },
    ]);
  });
});

const box = (name: string, extra: Partial<PlacedBox> = {}): PlacedBox => ({ name, measured: true, sub: { emits: 3, receives: 1 }, x: 0, y: 0, width: 190, height: 54, ...extra });

describe('the box of a service', () => {
  it('names each service shortly, and says under it and over it what its run tells', () => {
    expect(
      textsInEnglish(
        serviceBoxWordsOf([
          box('@shop/orders'),
          box('@shop/notifications-and-newsletters-dispatcher'),
          box('ledger', { measured: false }),
          box('shipping', { partial: { played: 12, total: 40 } }),
          box('inventory', { unrecordedCalls: true }),
          box('billing', { partner: { application: 'Finance' } }),
          box('archive', { partner: {} }),
          box('@acme/catalog'),
          box('@shop/catalog'),
        ]),
      ),
    ).toEqual([
      { name: 'orders', sub: 'emits 3 · receives 1', said: '@shop/orders' },
      { name: 'notifications-and-newsl…', sub: 'emits 3 · receives 1', said: '@shop/notifications-and-newsletters-dispatcher' },
      { name: 'ledger', sub: 'no run yet', said: 'ledger' },
      {
        name: 'shipping',
        sub: 'emits 3 · receives 1 · partial run',
        said: 'shipping: its only run kept played 12 of its 40 scenarios; the map shows what that part did, until a full run',
      },
      {
        name: 'inventory',
        sub: 'emits 3 · receives 1 · calls not measured',
        said: 'inventory: the calls its tests send it are not observed, so the map does not show the routes they play. To observe them, set the baseUrl field of back() in the init.ts of inventory: back({ baseUrl }).',
      },
      { name: 'billing', sub: 'Finance', said: 'billing: outside this application (Finance), exchanges with it' },
      { name: 'archive', sub: 'no application', said: 'archive: outside this application (no application), exchanges with it' },
      { name: '@acme/catalog', sub: 'emits 3 · receives 1', said: '@acme/catalog' },
      { name: '@shop/catalog', sub: 'emits 3 · receives 1', said: '@shop/catalog' },
    ]);
  });
});

describe('the elements of the map, by their ids', () => {
  it('gives each element drawn an id, what the page reads of it, and the ids it looks up', () => {
    expect(mapElementsOf(shop)).toEqual({
      elements: {
        e0: { kind: 'edge', from: 'orders', to: 'shipping', event: 'OrderConfirmed', key: 'orders|OrderConfirmed|shipping', loose: false },
        e1: { kind: 'edge', from: 'shipping', to: 'storefront', event: 'ParcelShipped', key: 'shipping|ParcelShipped|storefront', loose: false },
        e2: { kind: 'edge', from: 'orders', event: 'OrderArchived', key: 'orders|OrderArchived|undefined', loose: true },
        i0: { kind: 'incoming', index: 0, to: 'inventory', producer: 'warehouse' },
        i1: { kind: 'incoming', index: 1, to: 'shipping', producer: 'orders' },
        i2: { kind: 'incoming', index: 2, to: 'storefront' },
        u0: { kind: 'uncalled', index: 0, to: 'customers' },
        c0: { kind: 'call', index: 0, from: 'orders', to: 'catalog', routes: ['r0.0', 'r0.1'] },
        c1: { kind: 'call', index: 1, from: 'orders', to: 'inventory', routes: ['r1.0', 'r1.1'] },
        c2: { kind: 'call', index: 2, from: 'shipping', to: 'customers', routes: [] },
        c3: { kind: 'call', index: 3, from: 'storefront', to: 'orders', routes: ['r3.0', 'r3.1'] },
        c4: { kind: 'call', index: 4, from: 'shipping', system: 'carrier', routes: [] },
        c5: { kind: 'call', index: 5, from: 'orders', system: 'mailer', routes: [] },
        c6: { kind: 'call', index: 6, from: 'storefront', candidates: ['catalog', 'customers', 'inventory'], routes: ['r6.0', 'r6.1'] },
        'r0.0': { kind: 'route', call: 0, route: 'GET /products/:sku' },
        'r0.1': { kind: 'route', call: 0, route: 'GET /categories' },
        'r1.0': { kind: 'route', call: 1, route: 'POST /reservations' },
        'r1.1': { kind: 'route', call: 1, route: 'POST /releases' },
        'r3.0': { kind: 'route', call: 3, route: 'POST /orders' },
        'r3.1': { kind: 'route', call: 3, route: 'POST /payments' },
        'r6.0': { kind: 'route', call: 6, route: 'GET /status' },
        'r6.1': { kind: 'route', call: 6, route: 'GET /version' },
        n0: { kind: 'node', service: 'storefront', links: { emits: [], receives: ['e1', 'i2'], calls: ['c3', 'c6'], calledBy: [] } },
        n1: { kind: 'node', service: 'orders', links: { emits: ['e0', 'e2'], receives: [], calls: ['c0', 'c1', 'c5'], calledBy: ['c3'] } },
        n2: { kind: 'node', service: 'catalog', links: { emits: [], receives: [], calls: [], calledBy: ['c0'] } },
        n3: { kind: 'node', service: 'inventory', links: { emits: [], receives: ['i0'], calls: [], calledBy: ['c1'] } },
        n4: { kind: 'node', service: 'shipping', links: { emits: ['e1'], receives: ['e0', 'i1'], calls: ['c2', 'c4'], calledBy: [] } },
        n5: { kind: 'node', service: 'customers', links: { emits: [], receives: [], calls: [], calledBy: ['c2'] } },
        n6: { kind: 'node', service: 'ledger', links: { emits: [], receives: [], calls: [], calledBy: [] } },
      },
      index: {
        edges: {
          'orders|OrderConfirmed|shipping': 'e0',
          'shipping|ParcelShipped|storefront': 'e1',
          'orders|OrderArchived|undefined': 'e2',
        },
        emitted: { 'orders|OrderConfirmed': 'e0', 'shipping|ParcelShipped': 'e1', 'orders|OrderArchived': 'e2' },
        events: { OrderConfirmed: 'e0', ParcelShipped: 'e1', OrderArchived: 'e2' },
        loose: { 'orders|OrderArchived': 'e2' },
        calls: ['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6'],
        routes: {
          '0|GET /products/:sku': 'r0.0',
          '0|GET /categories': 'r0.1',
          '1|POST /reservations': 'r1.0',
          '1|POST /releases': 'r1.1',
          '3|POST /orders': 'r3.0',
          '3|POST /payments': 'r3.1',
          '6|GET /status': 'r6.0',
          '6|GET /version': 'r6.1',
        },
        nodes: { storefront: 'n0', orders: 'n1', catalog: 'n2', inventory: 'n3', shipping: 'n4', customers: 'n5', ledger: 'n6' },
        uncalled: ['u0'],
      },
    });
  });

  it('gives a shared message its trunk, and a busy arrow its routes and its line more', () => {
    const forked: ApplicationExchanges = {
      services: [service('orders'), service('shipping'), service('billing'), service('catalog')],
      edges: [
        { eventId: 'OrderConfirmed', fromService: 'orders', toService: 'shipping', toScenarios: 1 },
        { eventId: 'OrderConfirmed', fromService: 'orders', toService: 'billing', toScenarios: 1 },
      ],
      loose: [{ eventId: 'OrderArchived', fromService: 'orders' }],
      http: {
        links: [
          {
            fromService: 'orders',
            toService: 'catalog',
            routes: ['GET /a', 'GET /b', 'GET /c', 'GET /d', 'GET /e', 'GET /f', 'GET /g'].map((written) => route('catalog', written)),
            suspect: false,
          },
        ],
        outside: [],
        ambiguous: [],
        spread: [],
        flows: [],
      },
    };

    expect(mapElementsOf(forked)).toEqual({
      elements: {
        e0: { kind: 'edge', from: 'orders', to: 'shipping', event: 'OrderConfirmed', key: 'orders|OrderConfirmed|shipping', loose: false },
        e1: { kind: 'edge', from: 'orders', to: 'billing', event: 'OrderConfirmed', key: 'orders|OrderConfirmed|billing', loose: false },
        e2: { kind: 'edge', from: 'orders', event: 'OrderArchived', key: 'orders|OrderArchived|undefined', loose: true },
        t0: { kind: 'trunk', from: 'orders', event: 'OrderConfirmed', edges: ['e0', 'e1'], branches: ['e0', 'e1'] },
        c0: { kind: 'call', index: 0, from: 'orders', to: 'catalog', routes: ['r0.0', 'r0.1', 'r0.2', 'r0.3', 'r0.4', 'r0.5', 'r0.6'], more: 'm0' },
        'r0.0': { kind: 'route', call: 0, route: 'GET /a' },
        'r0.1': { kind: 'route', call: 0, route: 'GET /b' },
        'r0.2': { kind: 'route', call: 0, route: 'GET /c' },
        'r0.3': { kind: 'route', call: 0, route: 'GET /d' },
        'r0.4': { kind: 'route', call: 0, route: 'GET /e' },
        'r0.5': { kind: 'route', call: 0, route: 'GET /f' },
        'r0.6': { kind: 'route', call: 0, route: 'GET /g' },
        m0: { kind: 'more', call: 0 },
        n0: { kind: 'node', service: 'orders', links: { emits: ['e0', 'e1', 'e2'], receives: [], calls: ['c0'], calledBy: [] } },
        n1: { kind: 'node', service: 'shipping', links: { emits: [], receives: ['e0'], calls: [], calledBy: [] } },
        n2: { kind: 'node', service: 'billing', links: { emits: [], receives: ['e1'], calls: [], calledBy: [] } },
        n3: { kind: 'node', service: 'catalog', links: { emits: [], receives: [], calls: [], calledBy: ['c0'] } },
      },
      index: {
        edges: {
          'orders|OrderConfirmed|shipping': 'e0',
          'orders|OrderConfirmed|billing': 'e1',
          'orders|OrderArchived|undefined': 'e2',
        },
        emitted: { 'orders|OrderConfirmed': 'e0', 'orders|OrderArchived': 'e2' },
        events: { OrderConfirmed: 'e0', OrderArchived: 'e2' },
        loose: { 'orders|OrderArchived': 'e2' },
        calls: ['c0'],
        routes: {
          '0|GET /a': 'r0.0',
          '0|GET /b': 'r0.1',
          '0|GET /c': 'r0.2',
          '0|GET /d': 'r0.3',
          '0|GET /e': 'r0.4',
          '0|GET /f': 'r0.5',
          '0|GET /g': 'r0.6',
        },
        nodes: { orders: 'n0', shipping: 'n1', billing: 'n2', catalog: 'n3' },
        uncalled: [],
      },
    });
  });
});

describe('the elements of the map, read by their ids', () => {
  // A message or a service named with a quote broke a selector built from its name; two arrows with the same ends read as one.
  // The panel's own buttons keep their data-route: the script writes them, they are not the drawing.
  it('never reads the ends of an element off its drawing, only its id', () => {
    const gestures = MAP_SOURCES.map((file) => readFileSync(new URL(`../../../../../src/report/pages/application/map/${file}`, import.meta.url), 'utf8')).join('\n');

    expect(gestures.match(/getAttribute\('data-(from|to|event|service|call|incoming|uncalled|candidates|system|producer|edge|trunk)'\)|\[data-(from|to|event|service|call|route|incoming|uncalled|edge)=/g)).toBeNull();
  });
});
