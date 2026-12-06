import { describe, expect, it } from 'vitest';
import type { ApplicationExchanges } from '../../../../../../src/model/judgements/application/application-exchanges';
import { exchangeGeometry, type ExchangeGeometry } from '../../../../../../src/report/pages/application/map/drawing/exchange-geometry';
import type { ExpectedRoute } from '../../../../../../src/model/judgements/application/http-links';

const service = (name: string) => ({ name, measured: true, emits: 0, receives: 0 });
const edge = (fromService: string, toService: string, eventId: string) => ({ eventId, fromService, toService, toScenarios: 1 });
const route = (system: string, written: string): ExpectedRoute => ({ system, method: written.split(' ')[0]!, path: written.split(' ')[1]! });

const busyRoutes = [
  'GET /products',
  'GET /products/:sku',
  'POST /products',
  'PUT /products/:sku',
  'DELETE /products/:sku',
  'GET /categories',
  'GET /categories/:id/products/featured/this-week',
];

const application: ApplicationExchanges = {
  services: [
    { ...service('storefront'), front: true as const },
    service('orders'),
    service('catalog'),
    service('inventory'),
    service('notifications'),
    service('shipping'),
    { ...service('payments'), partner: { application: 'Billing' } },
    { ...service('archive'), partner: {} },
  ],
  edges: [
    edge('payments', 'orders', 'PaymentTaken'),
    edge('orders', 'notifications', 'OrderConfirmed'),
    edge('orders', 'shipping', 'OrderConfirmed'),
    edge('orders', 'notifications', 'OrderCancelled'),
    edge('shipping', 'notifications', 'ParcelShipped'),
    edge('notifications', 'archive', 'MailSent'),
    edge('notifications', 'storefront', 'MailShown'),
  ],
  loose: [
    { eventId: 'OrderArchived', fromService: 'orders' },
    { eventId: 'OrderAudited', fromService: 'orders' },
    { eventId: 'ParcelShipped', fromService: 'shipping' },
  ],
  incoming: [
    { toService: 'inventory', producer: 'warehouse', eventIds: ['StockCounted', 'StockLost'] },
    { toService: 'notifications', eventIds: ['NewsletterAsked'] },
  ],
  http: {
    links: [
      { fromService: 'storefront', toService: 'orders', routes: [route('orders', 'POST /orders')], suspect: false },
      { fromService: 'orders', toService: 'catalog', routes: busyRoutes.map((written) => route('catalog', written)), suspect: false },
      { fromService: 'orders', toService: 'inventory', routes: [route('inventory', 'POST /reservations')], suspect: false },
    ],
    outside: [{ fromService: 'shipping', system: 'carrier', routes: [route('carrier', 'POST /labels')], sure: true }],
    ambiguous: [{ fromService: 'shipping', route: route('platform', 'GET /status'), servers: ['catalog', 'inventory'] }],
    spread: [],
    flows: [],
    uncalled: [{ toService: 'catalog', routes: [{ method: 'POST', path: '/imports', scenarios: ['imports.feature:3|imports'] }] }],
  },
};

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const geometry = exchangeGeometry(application);
const boxOf = (name: string) => geometry.nodes.find((node) => node.name === name)!;
const bottomOf = (box: Box) => box.y + box.height;
const overlap = (one: Box, other: Box) => one.x < other.x + other.width && other.x < one.x + one.width && one.y < other.y + other.height && other.y < one.y + one.height;
const isAbove = (one: Box, other: Box) => bottomOf(one) <= other.y;
const ordinary = ['orders', 'catalog', 'inventory', 'notifications', 'shipping'].map(boxOf);

function everyBox(drawn: ExchangeGeometry): Box[] {
  const unique = new Map<string, Box>();
  for (const box of [
    ...drawn.nodes,
    ...drawn.calls.flatMap((call) => (call.api === undefined ? [] : [call.api])),
    ...drawn.incoming.filter((arrow) => !arrow.fromService).map((arrow) => arrow.source),
    ...drawn.uncalled.map((arrow) => arrow.source),
    ...drawn.arrows.flatMap((arrow) => (arrow.nowhere === undefined ? [] : [arrow.nowhere])),
  ]) {
    unique.set(`${box.x},${box.y},${box.width},${box.height}`, box);
  }
  return [...unique.values()];
}

describe('the placement of the map, by its properties', () => {
  it('draws one box per service, of the same size, and no box over another', () => {
    const boxes = everyBox(geometry);

    expect(geometry.nodes.map((node) => node.name)).toEqual(application.services.map((each) => each.name));
    expect(geometry.nodes.every((node) => node.width === 190 && node.height === 54)).toBe(true);
    expect(boxes.flatMap((box, at) => boxes.slice(at + 1).filter((other) => overlap(box, other)))).toEqual([]);
  });

  it('draws no service above the emitters and callers from outside the application', () => {
    const outside = [...geometry.incoming.filter((arrow) => !arrow.fromService).map((arrow) => arrow.source), ...geometry.uncalled.map((arrow) => arrow.source)];

    expect(outside).toHaveLength(3);
    expect(outside.every((source) => geometry.nodes.every((node) => !isAbove(node, source)))).toBe(true);
  });

  it('draws the external APIs below every service that is not a partner', () => {
    const apis = geometry.calls.filter((call) => call.kind === 'outside').map((call) => call.api!);

    expect(apis.every((api) => ordinary.every((node) => isAbove(node, api)))).toBe(true);
  });

  it('draws a partner that only emits to the application above its services, and one it emits to below them', () => {
    expect(ordinary.every((node) => isAbove(boxOf('payments'), node))).toBe(true);
    expect(ordinary.every((node) => isAbove(node, boxOf('archive')))).toBe(true);
  });

  it('draws no service above a front nothing feeds from outside', () => {
    expect(geometry.nodes.every((node) => !isAbove(node, boxOf('storefront')))).toBe(true);
  });

  it('draws an emitter above what it feeds and a caller above what it calls, between services neither front nor partner', () => {
    expect(isAbove(boxOf('orders'), boxOf('notifications'))).toBe(true);
    expect(isAbove(boxOf('orders'), boxOf('shipping'))).toBe(true);
    expect(isAbove(boxOf('shipping'), boxOf('notifications'))).toBe(true);
    expect(isAbove(boxOf('orders'), boxOf('catalog'))).toBe(true);
    expect(isAbove(boxOf('orders'), boxOf('inventory'))).toBe(true);
  });

  it('ends the events an emitter sends to nobody in a single box of its own', () => {
    const endOf = (eventId: string) => geometry.arrows.find((arrow) => arrow.loose && arrow.eventId === eventId)!.nowhere!;

    expect(endOf('OrderAudited')).toEqual(endOf('OrderArchived'));
    expect(endOf('ParcelShipped')).not.toEqual(endOf('OrderArchived'));
  });

  it('names an event once per emitter, the names between the same two services one under the other, a shared event on its trunk', () => {
    const named = geometry.arrows.filter((arrow) => arrow.label !== undefined).map((arrow) => `${arrow.fromService}:${arrow.eventId}`);
    const labelOf = (eventId: string) => geometry.arrows.find((arrow) => arrow.eventId === eventId)!.label!;

    expect(named).toEqual([
      'payments:PaymentTaken',
      'orders:OrderCancelled',
      'shipping:ParcelShipped',
      'notifications:MailSent',
      'notifications:MailShown',
      'orders:OrderArchived',
      'orders:OrderAudited',
    ]);
    expect(labelOf('OrderAudited').y - labelOf('OrderArchived').y).toBe(13);
    expect(geometry.trunks.map((trunk) => `${trunk.fromService}:${trunk.eventId}:${trunk.receivers.join(',')}:${trunk.label?.text}`)).toEqual([
      'orders:OrderConfirmed:notifications,shipping:OrderConfirmed',
    ]);
  });

  it('names a busy HTTP arrow by its first route, cut short when long, with room for six routes and one line more', () => {
    const busy = geometry.calls.find((call) => call.toService === 'catalog')!;

    expect(busy.label.text).toBe('GET /products');
    expect(busy.label.height).toBe(6 * 13 + 11);
    expect(busy.label.width).toBe(28 * 6.4);
  });

  it('keeps every box and every label inside the drawing', () => {
    const labels = [
      ...geometry.arrows.flatMap((arrow) => (arrow.label === undefined ? [] : [arrow.label])),
      ...geometry.calls.map((call) => call.label),
      ...geometry.incoming.map((arrow) => arrow.label),
      ...geometry.uncalled.map((arrow) => arrow.label),
      ...geometry.trunks.flatMap((trunk) => (trunk.label === undefined ? [] : [trunk.label])),
    ];
    const inside = (box: Box) => box.x >= 0 && box.y >= 0 && box.x + box.width <= geometry.width && bottomOf(box) <= geometry.height;

    expect([...everyBox(geometry), ...labels].filter((box) => !inside(box))).toEqual([]);
  });
});
