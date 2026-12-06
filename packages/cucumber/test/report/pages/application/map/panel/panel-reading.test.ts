import { describe, expect, it } from 'vitest';
import { badgeSizeOf, badgesOf, beforeNameOf, causesOriginOf, flowLineMarkOf, halfwayAlong, hopsTakenOf, isFlowTold, isListed, othersOf, shiftInto, stepsShownOf, stepsUnder, type PanelFlowStep } from '../../../../../../src/report/pages/application/map/panel/panel-reading';
import { differingLinesOf, pickedSamplesRoute, sampleHeadsOf, samplesRouteOf } from '../../../../../../src/report/pages/application/map/panel/call-panel-reading';
import { holeCountsOf } from '../../../../../../src/report/pages/application/map/panel/service-panel-reading';
import { receiversOpenedOf } from '../../../../../../src/report/pages/application/map/panel/event-panel-reading';

const confirmed = { fromService: 'orders', toService: 'shipping', eventId: 'OrderConfirmed' };
const flow: PanelFlowStep[] = [
  { arrow: 0, route: 'POST /orders', depth: 0 },
  { arrow: 1, route: 'GET /products/:sku', depth: 1 },
  { event: confirmed, depth: 1 },
  { arrow: 2, route: 'POST /labels', depth: 2 },
  { arrow: 0, route: 'GET /orders/:id', depth: 0 },
  { arrow: 1, route: 'GET /products/:sku', depth: 1 },
  { arrow: 0, route: 'POST /orders', depth: 0 },
];

describe('the steps under some routes of an arrow', () => {
  it('takes each step of the arrow on one of the routes, once, and every deeper step after it', () => {
    expect([
      stepsUnder(flow, 0, ['POST /orders']),
      stepsUnder(flow, 0, ['GET /orders/:id']),
      stepsUnder(flow, 1, ['GET /products/:sku']),
      stepsUnder(flow, 3, ['POST /orders']),
    ]).toEqual([[0, 1, 2, 3, 6], [4, 5], [1, 5], []]);
  });
});

describe('the steps an HTTP arrow lights', () => {
  it('lights those of the scenario shown, of the route chosen, or all of them', () => {
    const entry = { call: 0, scenario: { routes: ['GET /orders/:id'] } };

    expect([
      stepsShownOf(flow, entry, null),
      stepsShownOf(flow, entry, { arrow: 0, route: 'POST /orders' }),
      stepsShownOf(flow, entry, { arrow: 1, route: 'GET /products/:sku' }),
      stepsShownOf(flow, undefined, { arrow: 1, route: 'GET /products/:sku' }),
      stepsShownOf(flow, undefined, null),
    ]).toEqual([
      [4, 5],
      [0, 1, 2, 3, 6],
      [4, 5],
      [1, 5],
      [0, 1, 2, 3, 4, 5, 6],
    ]);
  });
});

describe('a line of the flow the panel tells', () => {
  it('numbers each line by its place, or the lit ones by their rank in the flow, the others dimmed', () => {
    expect([[0, 1, 2].map((at) => flowLineMarkOf(null, at)), [0, 1, 2, 3, 4].map((at) => flowLineMarkOf([4, 1, 3], at))]).toEqual([
      [{ numbered: 1 }, { numbered: 2 }, { numbered: 3 }],
      ['dim', { lit: 1 }, 'dim', { lit: 2 }, { lit: 3 }],
    ]);
  });

  it('tells a flow only when it has more steps than the arrow has routes', () => {
    expect([isFlowTold({ flow: [1, 2, 3], routes: [1, 2] }), isFlowTold({ flow: [1, 2], routes: [1, 2] }), isFlowTold({ routes: [] })]).toEqual([true, false, false]);
  });
});

describe('the requests told under a route', () => {
  const lone = [{ samples: [] }, { samples: [1] }, { samples: [] }];
  const two = [{ samples: [1] }, { samples: [1, 2] }];

  it('tells the route picked, else the only one that recorded some, and folds a route picked again', () => {
    expect([
      samplesRouteOf(lone, null),
      samplesRouteOf(two, null),
      samplesRouteOf(two, 0),
      samplesRouteOf(two, -1),
      pickedSamplesRoute(lone, null, 1),
      pickedSamplesRoute(lone, null, 0),
      pickedSamplesRoute(two, 0, 1),
    ]).toEqual([1, -1, 0, -1, -1, 0, 1]);
  });

  it('heads each request by its scenario, its status, and its rank when its scenario made several', () => {
    expect(
      sampleHeadsOf([
        { scenario: 'Places an order', status: 201 },
        { scenario: 'Retries', status: 503 },
        { scenario: 'Places an order' },
        { scenario: 'Retries', status: 201 },
        { scenario: 'Retries', status: 201 },
      ]),
    ).toEqual([
      { scenario: 'Places an order', status: 201, nth: 1 },
      { scenario: 'Retries', status: 503, nth: 1 },
      { scenario: 'Places an order', nth: 2 },
      { scenario: 'Retries', status: 201, nth: 2 },
      { scenario: 'Retries', status: 201, nth: 3 },
    ]);
  });
});

describe('the way of a chain to a clicked event arrow', () => {
  const placed = { fromService: 'orders', toService: 'payments', eventId: 'OrderPlaced' };
  const paid = { fromService: 'payments', toService: 'orders', eventId: 'PaymentTaken' };
  const shipped = { fromService: 'shipping', toService: 'notifications', eventId: 'ParcelShipped' };
  const mailed = { fromService: 'notifications', toService: 'archive', eventId: 'MailSent' };
  const chain = {
    hops: [placed, paid, confirmed, shipped, mailed],
    tree: [{ hop: 0, onward: [{ hop: 1, onward: [{ hop: 2, onward: [{ hop: 3, onward: [{ hop: 4, onward: [] }] }] }] }] }],
  };
  const forked = {
    hops: [placed, paid, shipped],
    tree: [
      {
        hop: 0,
        onward: [
          { hop: 1, onward: [] },
          { hop: 2, onward: [] },
        ],
      },
    ],
  };

  it('takes the arrows from the root to it and all those below it, or the whole chain', () => {
    expect([hopsTakenOf(chain, confirmed), hopsTakenOf(forked, paid), hopsTakenOf(forked, null), hopsTakenOf(forked, mailed)]).toEqual([
      [
        { fromService: 'orders', toService: 'payments', eventId: 'OrderPlaced' },
        { fromService: 'payments', toService: 'orders', eventId: 'PaymentTaken' },
        { fromService: 'orders', toService: 'shipping', eventId: 'OrderConfirmed' },
        { fromService: 'shipping', toService: 'notifications', eventId: 'ParcelShipped' },
        { fromService: 'notifications', toService: 'archive', eventId: 'MailSent' },
      ],
      [
        { fromService: 'orders', toService: 'payments', eventId: 'OrderPlaced' },
        { fromService: 'payments', toService: 'orders', eventId: 'PaymentTaken' },
      ],
      [
        { fromService: 'orders', toService: 'payments', eventId: 'OrderPlaced' },
        { fromService: 'payments', toService: 'orders', eventId: 'PaymentTaken' },
        { fromService: 'shipping', toService: 'notifications', eventId: 'ParcelShipped' },
      ],
      [
        { fromService: 'orders', toService: 'payments', eventId: 'OrderPlaced' },
        { fromService: 'payments', toService: 'orders', eventId: 'PaymentTaken' },
        { fromService: 'shipping', toService: 'notifications', eventId: 'ParcelShipped' },
      ],
    ]);
  });
});

describe('the lines of a message whose field is in question', () => {
  it('reads the path of a field from its indentation, marked by the field in question it is or ends with', () => {
    const message = JSON.stringify({ order: { id: 7, lines: [{ sku: 'A1' }], customer: { id: 3 } }, id: 1 }, null, 2);

    expect(differingLinesOf(message, ['order.lines', 'customer.id', 'id'])).toEqual([
      { line: '{' },
      { line: '  "order": {' },
      { line: '    "id": 7,', path: 'id' },
      { line: '    "lines": [', path: 'order.lines' },
      { line: '      {' },
      { line: '        "sku": "A1"' },
      { line: '      }' },
      { line: '    ],' },
      { line: '    "customer": {' },
      { line: '      "id": 3', path: 'customer.id' },
      { line: '    }' },
      { line: '  },' },
      { line: '  "id": 1', path: 'id' },
      { line: '}' },
    ]);
  });
});

describe('the numbers put on the map', () => {
  it('gathers the steps of one element under one badge, and puts none for a lone step', () => {
    expect([
      badgesOf([
        { of: 'call:0', number: 1 },
        { of: 'route:1|GET /products/:sku', number: 2 },
        { of: 'call:0', number: 3 },
        { of: 'call:0', number: 3 },
        { of: 'edge:orders|OrderConfirmed|shipping', number: 4 },
      ]),
      badgesOf([{ of: 'call:0', number: 1 }]),
      badgesOf([
        { of: 'call:0', number: 1 },
        { of: 'call:0', number: 2 },
      ]),
    ]).toEqual([
      [
        { of: 'call:0', numbers: [1, 3] },
        { of: 'route:1|GET /products/:sku', numbers: [2] },
        { of: 'edge:orders|OrderConfirmed|shipping', numbers: [4] },
      ],
      [],
      [{ of: 'call:0', numbers: [1, 2] }],
    ]);
  });

  it('sizes a badge by its numbers, smaller on the name of a route, and places it before that name', () => {
    expect([badgeSizeOf([2], true, 1.6), badgeSizeOf([1, 3], false, 1.6), beforeNameOf({ x: 120, y: 48 }, 21)]).toEqual([
      { text: '2', scale: 0.75, width: 12.75, height: 12 },
      { text: '1 · 3', scale: 1.6, width: 72, height: 25.6 },
      { x: 106.5, y: 44 },
    ]);
  });

  it('places a badge halfway along its arrow', () => {
    expect([halfwayAlong('M10,10 L10,50 L70,50'), halfwayAlong('M0,0 L0,0 L0,20'), halfwayAlong('M5,5 L5,5'), halfwayAlong('')]).toEqual([
      { x: 20, y: 50 },
      { x: 0, y: 10 },
      { x: 5, y: 5 },
      null,
    ]);
  });
});

describe('the list of the scenarios of an arrow', () => {
  it('keeps a scenario whose title, service or events hold the text, whatever its case', () => {
    const ships = { scenario: { title: 'Ships an order', service: 'shipping' }, chain: { events: ['OrderConfirmed', 'ParcelShipped'] } };
    const pays = { scenario: { title: 'Pays', service: 'payments' } };

    expect([
      isListed(ships, ''),
      isListed(ships, 'SHIP'),
      isListed(ships, 'parcelship'),
      isListed(ships, 'order ship'),
      isListed(pays, 'payments'),
      isListed(pays, 'confirmed'),
    ]).toEqual([true, true, true, true, true, false]);
  });

  it('counts the others than the one shown, and offers a filter past ten', () => {
    expect([othersOf(1), othersOf(2), othersOf(10), othersOf(11)]).toEqual([
      { others: 0, filtered: false },
      { others: 1, filtered: false },
      { others: 9, filtered: false },
      { others: 10, filtered: true },
    ]);
  });
});

describe('who starts what leads to an event arrow', () => {
  it('is the first scenario of the first call of the first path that called its route', () => {
    const scenarios = (arrow: number) => (arrow === 3 ? [{ routes: ['GET /orders'] }, { routes: ['POST /orders', 'GET /orders'] }, { routes: ['POST /orders'] }] : []);
    const byCall = [
      [
        { arrow: 3, route: 'POST /orders', depth: 0 },
        { event: confirmed, depth: 1 },
      ],
    ];

    expect([
      causesOriginOf(byCall, scenarios),
      causesOriginOf([[{ arrow: 4, route: 'POST /orders', depth: 0 }]], scenarios),
      causesOriginOf([[{ event: confirmed, depth: 0 }]], scenarios),
      causesOriginOf(undefined, scenarios),
    ]).toEqual([{ scenario: { routes: ['POST /orders', 'GET /orders'] }, call: 3 }, null, undefined, undefined]);
  });
});

describe('the count of the holes', () => {
  it('counts those of the nature shown, out of them all', () => {
    const groups = [
      { holes: [{ nature: 'event' }, { nature: 'event' }] },
      { holes: [{ nature: 'http' }] },
      { holes: [{ nature: 'http' }, { nature: 'http' }, { nature: 'http' }] },
    ];

    expect(['all', 'http', 'event'].map((showing) => holeCountsOf(groups, showing))).toEqual([
      { count: 6, total: 6 },
      { count: 4, total: 6 },
      { count: 2, total: 6 },
    ]);
  });
});

describe('the scenarios of a receiver opened', () => {
  it('keeps those the reader opened on the same arrow, else opens a lone one', () => {
    const lone = [{ scenarios: [{ index: 0 }] }];
    const several = [{ scenarios: [{ index: 0 }, { index: 1 }] }, { scenarios: [{ index: 2 }] }];

    expect([receiversOpenedOf(several, [2]), receiversOpenedOf(lone, []), receiversOpenedOf(lone, null), receiversOpenedOf(several, null)]).toEqual([[2], [], [0], []]);
  });
});

describe('the map brought back into view', () => {
  it('moves what is lit into the frame, its margin kept, or its focus to the middle when it is too wide', () => {
    expect([
      shiftInto(100, 300, 0, 800, null),
      shiftInto(-50, 200, 0, 800, null),
      shiftInto(600, 900, 0, 800, null),
      shiftInto(-100, 900, 0, 800, 50),
      shiftInto(-100, 900, 0, 800, null),
    ]).toEqual([0, 74, -124, 350, 0]);
  });
});
