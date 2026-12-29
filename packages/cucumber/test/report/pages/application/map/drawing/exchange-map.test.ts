import type { Locale } from '../../../../../../src/i18n';
import { Window } from '../../../../page-window';
import { afterEach, describe, expect, it } from 'vitest';
import type { ApplicationExchanges } from '../../../../../../src/model/judgements/application/application-exchanges';
import type { ApplicationHttp, ExpectedRoute } from '../../../../../../src/model/judgements/application/http-links';
import { mapPageOf } from '../../home/map-page';
import { textsIn } from '../../../../texts-in-english';
import { exchangeGeometry, exchangeLayout } from '../../../../../../src/report/pages/application/map/drawing/exchange-geometry';
import { exchangeMapTextsOf, mapLegendOf, type ExchangeMapTexts, type LegendItem } from '../../../../../../src/report/pages/application/map/application-map-screen-view';
import { incomingDetailsOf, type IncomingDetail } from '../../../../../../src/report/pages/application/map/panel/call-details-view';

/** The drawing as the map's section places it, its texts said by the map's view. */
function drawnMap(exchanges: ApplicationExchanges, locale: Locale): string {
  const geometry = exchangeGeometry(exchanges);
  return exchangeMap(exchanges, geometry, textsIn(exchangeMapTextsOf(exchanges, geometry), locale) as ExchangeMapTexts<string>, 'drawing');
}
import { exchangeMap } from '../../../../../../src/report/pages/application/map/drawing/exchange-map';

let window: Window | undefined;

afterEach(async () => {
  await window?.happyDOM.close();
  window = undefined;
});

const service = (name: string, measured = true) => ({ name, measured, emits: 0, receives: 0 });
const edge = (fromService: string, toService: string, eventId = `${fromService}To${toService}`) => ({ eventId, fromService, toService, toScenarios: 2 });

const exchanges: ApplicationExchanges = {
  services: [service('front'), service('products'), service('api'), service('messaging', false), service('alone')],
  edges: [edge('products', 'api', 'ProductUpdated'), edge('api', 'front', 'NotificationSent'), edge('products', 'api', 'ProductRemoved')],
  loose: [{ eventId: 'OrderDeleted', fromService: 'api' }],
};

describe('the map of the exchanges, laid out', () => {
  it('ranks an emitter before what it feeds, and the services that exchange nothing last', () => {
    expect(exchangeLayout(exchanges).map(({ name, rank }) => `${name}:${rank}`)).toEqual(['front:2', 'products:0', 'api:1', 'messaging:3', 'alone:3']);
  });

  it('names the messages between the same two services one under the other, each name in its own arrow', () => {
    const { arrows } = exchangeGeometry(exchanges);
    const labelOf = (eventId: string) => arrows.find((arrow) => arrow.eventId === eventId)!.label!;
    window = new Window();
    window.document.body.innerHTML = drawnMap(exchanges, 'en');

    expect(labelOf('ProductRemoved').x).toBe(labelOf('ProductUpdated').x);
    expect(labelOf('ProductRemoved').y).toBeGreaterThan(labelOf('ProductUpdated').y);
    expect(labelOf('ProductRemoved').y - labelOf('ProductUpdated').y).toBeLessThan(20);
    expect(window.document.querySelector('.edge[data-event="ProductRemoved"] text')?.textContent).toBe('ProductRemoved');
    expect(window.document.querySelector('.edge[data-event="ProductUpdated"] text')?.textContent).toBe('ProductUpdated');
  });

  it('cuts a cycle rather than going round it', () => {
    const cycle: ApplicationExchanges = { services: [service('a'), service('b')], edges: [edge('a', 'b'), edge('b', 'a')], loose: [] };

    expect(exchangeLayout(cycle).map((placed) => placed.rank)).toEqual([1, 1]);
  });

  it('draws an emitter above the service it feeds: a long chain grows the map down, as the page scrolls', () => {
    const { nodes } = exchangeGeometry(exchanges);
    const at = (name: string) => nodes.find((node) => node.name === name)!;

    expect(at('products').y + at('products').height).toBeLessThanOrEqual(at('api').y);
    expect(at('api').y + at('api').height).toBeLessThanOrEqual(at('front').y);
  });
});

describe('the labels of the map', () => {
  const demoShop: ApplicationExchanges = {
    services: ['catalog', 'customers', 'inventory', 'notifications', 'orders', 'shipping', 'storefront'].map((name) => service(name)),
    edges: [
      edge('customers', 'notifications', 'CustomerDeleted'),
      edge('customers', 'notifications', 'CustomerRegistered'),
      edge('inventory', 'notifications', 'OrderConfirmed'),
      edge('inventory', 'shipping', 'OrderConfirmed'),
      edge('inventory', 'notifications', 'StockShortage'),
      edge('inventory', 'notifications', 'StockReplenished'),
      edge('notifications', 'storefront', 'orderShipped'),
      edge('notifications', 'storefront', 'orderDelivered'),
      edge('orders', 'shipping', 'OrderCancelled'),
      edge('shipping', 'notifications', 'OrderDelivered'),
      edge('shipping', 'notifications', 'OrderShipped'),
    ],
    loose: [{ eventId: 'PriceChanged', fromService: 'catalog' }, { eventId: 'ProductWithdrawn', fromService: 'catalog' }],
  };
  type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  const eventLabels = ({ arrows, trunks }: ReturnType<typeof exchangeGeometry>) => [
    ...arrows.flatMap((arrow) => (arrow.label === undefined ? [] : [{ eventId: arrow.eventId, ...arrow.label }])),
    ...trunks.flatMap((trunk) => (trunk.label === undefined ? [] : [{ ...trunk.label, eventId: trunk.eventId }])),
  ];

  it('sets each message at the exit of its emitter, over no other label and no service', () => {
    const drawn = exchangeGeometry(demoShop);
    const { nodes } = drawn;
    const labels = eventLabels(drawn);
    const crossed = labels.flatMap((label, index) => [
      ...labels.slice(index + 1).filter((other) => overlap(label, other)).map((other) => `${label.eventId} × ${other.eventId}`),
      ...nodes.filter((node) => overlap(label, node)).map((node) => `${label.eventId} × ${node.name}`),
    ]);

    expect(crossed).toEqual([]);
  });

  it('draws a front at the top, its users coming in there, whatever messages come back to it', () => {
    const shop: ApplicationExchanges = {
      services: [service('notifications'), { ...service('storefront'), front: true }, service('orders')],
      edges: [edge('orders', 'notifications', 'OrderPlaced'), edge('notifications', 'storefront', 'orderShipped')],
      loose: [],
      http: { links: [{ fromService: 'storefront', toService: 'orders', routes: [route('orders', 'POST /orders')], suspect: false }], outside: [], ambiguous: [], spread: [], flows: [] },
    };
    const { nodes } = exchangeGeometry(shop);
    const top = (name: string) => nodes.find((node) => node.name === name)!.y;

    expect(top('storefront')).toBeLessThan(top('orders'));
    expect(top('storefront')).toBeLessThan(top('notifications'));
  });

  it('keeps every box, arrow and label inside the drawing', () => {
    const drawn = exchangeGeometry(demoShop);
    const { width, height, nodes, arrows } = drawn;
    const points = arrows.flatMap((arrow) => [...arrow.route.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) })));
    const areas = [...nodes, ...eventLabels(drawn)];

    expect(points.filter(({ x, y }) => x < 0 || x > width || y < 0 || y > height)).toEqual([]);
    expect(areas.filter((area) => area.x < 0 || area.x + area.width > width || area.y < 0 || area.y + area.height > height)).toEqual([]);
  });

  it('keeps a long flow narrow, its length in the height', () => {
    const chain: ApplicationExchanges = {
      services: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((name) => service(name)),
      edges: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name, index) => edge(name, 'abcdefgh'[index + 1]!, `Event${index}`)),
      loose: [],
    };
    const { width, height } = exchangeGeometry(chain);

    expect(width).toBeLessThan(height);
  });

  it('names at most six routes beside a busy arrow, inside the map, the others behind one line more', () => {
    const paths = ['/orders', '/orders/:id', '/orders/:id/lines', '/orders/:id/refunds', '/carts', '/carts/:id', '/quotes', '/quotes/:id'];
    const busy: ApplicationExchanges = {
      services: [service('storefront'), service('orders')],
      edges: [edge('orders', 'storefront', 'OrderPlaced'), edge('orders', 'storefront', 'OrderShipped'), edge('storefront', 'orders', 'CartSaved')],
      loose: [],
      http: { links: [{ fromService: 'storefront', toService: 'orders', routes: paths.map((path) => route('orders', `GET ${path}`)), suspect: false }], outside: [], ambiguous: [], spread: [], flows: [] },
    };
    window = new Window();
    window.document.body.innerHTML = drawnMap(busy, 'fr');
    const document = window.document as unknown as Document;
    const [width, height] = document.querySelector('svg')!.getAttribute('viewBox')!.split(' ').slice(2).map(Number);
    const names = Array.from(document.querySelectorAll('.routes text')).map((text) => ({ text: text.textContent, x: Number(text.getAttribute('x')), y: Number(text.getAttribute('y')) }));

    expect(Array.from(document.querySelectorAll('.routes .route:not(.beyond)')).map((line) => line.getAttribute('data-route'))).toEqual(paths.slice(0, 6).map((path) => `GET ${path}`));
    expect(document.querySelectorAll('.routes .route.beyond')).toHaveLength(2);
    expect(document.querySelector('.routes .routes-more')?.textContent).toBe('+2 autres');
    expect(names.filter((name) => name.x < 0 || name.y < 0 || name.x > width! || name.y > height!)).toEqual([]);
  });

  it('labels a message once at its emitter, whatever the services it reaches', () => {
    const labelled = eventLabels(exchangeGeometry(demoShop)).map((label) => label.eventId);

    expect(labelled.filter((eventId) => eventId === 'OrderConfirmed')).toHaveLength(1);
    expect(labelled).toHaveLength(12);
  });

  it('sends a message to several services along one arrow out of its emitter, named there, that parts into a branch per receiver', () => {
    const { nodes, arrows, trunks } = exchangeGeometry(demoShop);
    const inventory = nodes.find((node) => node.name === 'inventory')!;
    const starts = arrows.filter((arrow) => arrow.fromService === 'inventory' && arrow.eventId === 'OrderConfirmed').map((arrow) => arrow.route.split(' ')[0]);
    const [trunk] = trunks;

    expect(trunks.map(({ fromService, eventId, receivers }) => `${fromService} ${eventId} → ${receivers.join(', ')}`)).toEqual(['inventory OrderConfirmed → notifications, shipping']);
    expect(new Set(starts).size).toBe(1);
    expect(trunk!.route.startsWith(starts[0]!)).toBe(true);
    expect(trunk!.label!.y).toBeGreaterThanOrEqual(inventory.y + inventory.height);
    expect(arrows.filter((arrow) => arrow.eventId === 'OrderConfirmed').every((arrow) => arrow.label === undefined)).toBe(true);
  });
});

describe('the exchanges on an application’s home', () => {
  async function section(drawn: ApplicationExchanges): Promise<Document> {
    window = new Window({ url: 'http://localhost/applications/Acme/' });
    window.document.write(mapPageOf({ services: [], chains: [], exchanges: drawn, arrows: [] }));
    await window.happyDOM.waitUntilComplete();
    return window.document as unknown as Document;
  }

  it('draws a box per service, an arrow per message, the loose ones apart, a service without a run greyed', async () => {
    const document = await section(exchanges);

    expect(Array.from(document.querySelectorAll('.map .node-name')).map((name) => name.textContent)).toEqual(['front', 'products', 'api', 'messaging', 'alone']);
    expect(Array.from(document.querySelectorAll('.map .edge:not(.loose) text')).map((label) => label.textContent)).toEqual(['ProductUpdated', 'NotificationSent', 'ProductRemoved']);
    expect(Array.from(document.querySelectorAll('.map .edge.loose text')).map((label) => label.textContent)).toEqual(['OrderDeleted']);
    expect(document.querySelector('.map .node.grey .node-sub')?.textContent).toBe('pas encore de run');
  });

  it('says on its box that a service has only a partial run, and how much of its suite it played', async () => {
    const partial: ApplicationExchanges = { ...exchanges, services: exchanges.services.map((one) => (one.name === 'api' ? { ...one, partial: { played: 1, total: 208 } } : one)) };
    const document = await section(partial);
    const api = document.querySelector('.map .node.partial');

    expect(api?.getAttribute('data-service')).toBe('api');
    expect(api?.querySelector('.node-sub')?.textContent).toBe('émet 0 · reçoit 0 · run partiel');
    expect(api?.querySelector('title')?.textContent).toBe(
      "api : son seul run gardé n'a joué que 1 des 208 scénarios ; la carte montre ce que cette partie a fait, jusqu'au premier run complet",
    );
    expect(document.querySelectorAll('.map .node.partial')).toHaveLength(1);
  });

  it('marks each arrow with its message and its two services, each box with its service', async () => {
    const document = await section(exchanges);

    expect(Array.from(document.querySelectorAll('.map .edge')).map((arrow) => `${arrow.getAttribute('data-from')}>${arrow.getAttribute('data-event')}>${arrow.getAttribute('data-to') ?? ''}`)).toEqual([
      'products>ProductUpdated>api',
      'api>NotificationSent>front',
      'products>ProductRemoved>api',
      'api>OrderDeleted>',
    ]);
    expect(Array.from(document.querySelectorAll('.map .node')).map((node) => node.getAttribute('data-service'))).toEqual(['front', 'products', 'api', 'messaging', 'alone']);
  });

  it('tells a message when its arrow is clicked, and lights it alone', async () => {
    const document = await section(exchanges);
    const arrows = document.querySelectorAll('.map .edge');
    const lit = () => Array.from(document.querySelectorAll('.map .edge.path')).map((arrow) => arrow.getAttribute('data-event'));

    (arrows[0] as unknown as HTMLElement).dispatchEvent(new window!.Event('click') as unknown as Event);
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('ProductUpdated');
    expect(document.querySelector('#amapArrow .amap-received-count')?.textContent).toBe('products → api : reçu dans 2 scénarios de api.');
    expect(document.querySelector('#amapArrow .amap-proof-said')?.textContent).toBe("Rien à comparer : le lien ne repose que sur le nom du message.");
    expect(lit()).toEqual(['ProductUpdated']);

    (arrows[3] as unknown as HTMLElement).dispatchEvent(new window!.Event('click') as unknown as Event);
    expect(lit()).toEqual(['OrderDeleted']);
  });

  it('says in its key and its note what the map draws: what the tests of each side cover, not what the system does', async () => {
    const document = await section(exchanges);

    expect(document.querySelector('.amap-intro')?.textContent).toMatch(/^Ce que les tests de chaque service montrent de leurs échanges, d'après leurs derniers runs\./);
    expect(document.querySelector('.map-legend')?.textContent).toContain("un message publié dans les tests d'un service, reçu dans ceux d'un autre");
  });

  it('says so when no message goes between the services', async () => {
    const document = await section({ services: [service('api')], edges: [], loose: [] });

    expect(document.querySelector('.map')).toBeNull();
    expect(document.querySelector('.map-empty')?.textContent).toBe("Aucun message ni appel HTTP ne passe entre ces services, d'après leurs derniers runs.");
  });
});

const route = (system: string, written: string, calls?: ExpectedRoute['calls']): ExpectedRoute => ({
  system,
  method: written.split(' ')[0]!,
  path: written.split(' ')[1]!,
  ...(calls === undefined ? {} : { calls }),
});

describe('what comes from outside the application above its services, what goes out below them', () => {
  const outside: ApplicationExchanges = {
    services: [{ ...service('storefront'), front: true as const }, service('orders'), service('notifications')],
    edges: [edge('orders', 'notifications', 'OrderConfirmed'), edge('orders', 'storefront', 'OrderShipped')],
    loose: [{ eventId: 'OrderArchived', fromService: 'notifications' }],
    incoming: [
      { toService: 'orders', producer: 'pricing', eventIds: ['PriceChanged', 'PriceDropped'] },
      { toService: 'notifications', producer: 'pricing', eventIds: ['PriceChanged'] },
      { toService: 'notifications', eventIds: ['NewsletterAsked'] },
    ],
    http: { links: [], outside: [{ fromService: 'orders', system: 'payments', routes: [route('payments', 'POST /refunds')], sure: true }], ambiguous: [], spread: [], flows: [] },
  };
  const bottomOf = (box: { readonly y: number; readonly height: number }) => box.y + box.height;

  it('draws each emitter a receiver declares once, above every service, an arrow to each receiver', () => {
    const { nodes, incoming } = exchangeGeometry(outside);
    const services = nodes.filter((node) => node.name !== 'storefront');

    expect(incoming.map((arrow) => `${arrow.producer ?? '?'} → ${arrow.toService}`)).toEqual(['pricing → orders', 'pricing → notifications', '? → notifications']);
    expect(incoming[0]?.source).toEqual(incoming[1]?.source);
    expect(incoming.every((arrow) => services.every((node) => bottomOf(arrow.source) <= node.y))).toBe(true);
    expect(incoming[0]?.label.text).toBe('PriceChanged +1');
  });

  it('draws an arrow whose declared emitter is a service of the application from that service, with no box of its own', () => {
    const declaredInside = { ...outside, incoming: [{ toService: 'notifications', producer: 'orders', eventIds: ['OrderArchived'] }] };
    const { nodes, incoming } = exchangeGeometry(declaredInside);
    const orders = nodes.find((node) => node.name === 'orders')!;

    expect(incoming[0]?.fromService).toBe(true);
    expect(incoming[0]?.source).toEqual({ x: orders.x, y: orders.y, width: orders.width, height: orders.height });
    expect(drawnMap(declaredInside, 'fr')).not.toContain('class="source');
  });

  it('says of an emitter declared under the name of a service of the application that none of its tests emits them', () => {
    const declaredInside = { ...outside, incoming: [{ toService: 'notifications', producer: 'orders', eventIds: ['OrderArchived'] }] };

    expect((textsIn(incomingDetailsOf(declaredInside), 'fr') as IncomingDetail<string>[])[0]?.said[1]).toBe(
      "Leur émetteur, tel que notifications le déclare : orders, un service de l'application dont aucun test ne les émet.",
    );
  });

  it('draws the external APIs below every service', () => {
    const { nodes, calls } = exchangeGeometry(outside);

    expect(calls[0]!.api!.y).toBeGreaterThanOrEqual(Math.max(...nodes.map(bottomOf)));
  });

  // A message nobody receives leads nowhere: its arrow stays short, its end a box of its own, not a question mark at the foot of the map.
  describe('the messages a service emits that no service of the application receives', () => {
    const chain: ApplicationExchanges = {
      services: [service('orders'), service('stock'), service('shipping')],
      edges: [edge('orders', 'stock', 'OrderPlaced'), edge('stock', 'shipping', 'StockReserved')],
      loose: [{ eventId: 'OrderArchived', fromService: 'orders' }, { eventId: 'OrderAudited', fromService: 'orders' }],
      http: { links: [], outside: [{ fromService: 'shipping', system: 'carrier', routes: [route('carrier', 'POST /parcels')], sure: true }], ambiguous: [], spread: [], flows: [] },
    };

    it('end in one box per emitter, right under it, above the services further down the chain', () => {
      const { nodes, arrows } = exchangeGeometry(chain);
      const [archived, audited] = arrows.filter((arrow) => arrow.loose);
      const orders = nodes.find((node) => node.name === 'orders')!;
      const shipping = nodes.find((node) => node.name === 'shipping')!;

      expect(archived!.nowhere).toEqual(audited!.nowhere);
      expect(archived!.nowhere!.y).toBeGreaterThanOrEqual(bottomOf(orders));
      expect(bottomOf(archived!.nowhere!)).toBeLessThanOrEqual(shipping.y);
    });

    it('draw that box once, saying no receiver is tested, and no question mark', () => {
      const map = drawnMap(chain, 'fr');

      expect(map.match(/<g class="nowhere"/g)).toHaveLength(1);
      expect(map).toMatch(/<g class="nowhere"[^>]*><rect [^>]*\/><text [^>]*>aucun récepteur testé<\/text><\/g>/);
      expect(map).not.toContain('edge-out');
    });
  });

  it('marks the box of a front with a screen, where the application\'s users come in', () => {
    const map = drawnMap(outside, 'fr');

    expect(map.match(/class="node-front"/g)).toHaveLength(1);
    expect(map).toMatch(/data-service="storefront"[^]*?class="node-front"/);
  });

  it('marks a message a front receives as a push, on the map and on what comes to it from outside', () => {
    const pushed = { ...outside, incoming: [{ toService: 'storefront', eventIds: ['CartExpired'] }] };
    const { incoming } = exchangeGeometry(pushed);

    expect(incoming[0]?.push).toBe(true);
    expect(incoming[0]?.label.text).toBe('🔌 CartExpired');
    expect(drawnMap(pushed, 'fr')).toContain('>🔌 OrderShipped</text>');
  });
});

describe("the known partners of an application, in the bands around its services", () => {
  const withPartners: ApplicationExchanges = {
    services: [
      { ...service('storefront'), front: true as const },
      service('orders'),
      service('notifications'),
      { ...service('payments'), partner: { application: 'Billing' } },
      { ...service('archive'), partner: {} },
      { ...service('ledger'), partner: {} },
    ],
    edges: [edge('payments', 'orders', 'PaymentTaken'), edge('orders', 'notifications', 'OrderConfirmed'), edge('notifications', 'archive', 'MailSent'), edge('payments', 'storefront', 'PaymentShown')],
    loose: [],
    http: { links: [{ fromService: 'orders', toService: 'ledger', routes: [route('ledger', 'POST /entries')], suspect: false }], outside: [], ambiguous: [], spread: [], flows: [] },
  };
  const bottomOf = (box: { readonly y: number; readonly height: number }) => box.y + box.height;

  it('draws a partner that only feeds the application above its services, one it feeds or calls below them', () => {
    const { nodes } = exchangeGeometry(withPartners);
    const at = (name: string) => nodes.find((node) => node.name === name)!;
    const services = ['storefront', 'orders', 'notifications'].map(at);

    expect(services.every((node) => bottomOf(at('payments')) <= node.y)).toBe(true);
    expect(services.every((node) => at('archive').y >= bottomOf(node) && at('ledger').y >= bottomOf(node))).toBe(true);
  });

  it('draws a partner dashed, named with its application, or as of none', () => {
    const map = drawnMap(withPartners, 'fr');

    expect(map).toMatch(/class="node partner"[^>]*data-service="payments"[^]*?<title[^>]*>payments : hors de cette application \(Billing\), échange avec elle<\/title>[^]*?class="node-sub"[^>]*>Billing</);
    expect(map).toMatch(/class="node partner"[^>]*data-service="archive"[^]*?class="node-sub"[^>]*>hors application</);
    expect(map.match(/class="node partner"/g)).toHaveLength(3);
  });

  it('names a box without its npm scope, whole over it, the scope kept where two names would read the same', () => {
    const scoped: ApplicationExchanges = {
      services: [service('@shop/orders'), service('@shop/stock'), { ...service('@tools/stock'), partner: {} }],
      edges: [edge('@shop/orders', '@shop/stock', 'OrderPlaced'), edge('@shop/orders', '@tools/stock', 'OrderPlaced')],
      loose: [],
    };
    const names = [...drawnMap(scoped, 'en').matchAll(/class="node-name"[^>]*>([^<]*)</g)].map((match) => match[1]);

    expect(names).toEqual(['orders', '@shop/stock', '@tools/stock']);
  });

  it('keys the partners in the legend only where the map draws one', () => {
    const partnerKey = "projet hors de l'application qui échange avec elle, sous le nom de son application";

    expect((textsIn(mapLegendOf(withPartners, []), 'fr') as LegendItem<string>[]).some((item) => item.text.includes(partnerKey))).toBe(true);
    expect((textsIn(mapLegendOf(exchanges, []), 'fr') as LegendItem<string>[]).some((item) => item.text.includes(partnerKey))).toBe(false);
  });
});

describe('the HTTP calls on the map', () => {
  const http: ApplicationHttp = {
    links: [
      { fromService: 'orders', toService: 'catalog', routes: [route('catalog', 'GET /products/:sku', { count: 7, scenarios: ['s1', 's2', 's3', 's4', 's5', 's6'] })], suspect: false },
      { fromService: 'orders', toService: 'inventory', routes: [route('inventory', 'POST /reservations', { count: 1, scenarios: ['s1'] }), route('inventory', 'POST /releases', { count: 0, scenarios: [] })], suspect: false },
      { fromService: 'shipping', toService: 'customers', routes: [route('platform', 'GET /health')], suspect: true },
    ],
    outside: [
      { fromService: 'orders', system: 'payments', routes: [route('payments', 'POST /refunds')], sure: true },
      { fromService: 'orders', system: 'carrier', routes: [route('carrier', 'DELETE /labels/:trackingNumber'), route('carrier', 'POST /labels')], sure: true },
    ],
    ambiguous: [{ fromService: 'shipping', route: route('platform', 'GET /status'), servers: ['catalog', 'customers'] }],
    spread: [],
    flows: [],
  };
  const withHttp: ApplicationExchanges = {
    services: ['catalog', 'customers', 'inventory', 'orders', 'shipping'].map((name) => service(name)),
    edges: [edge('inventory', 'shipping', 'OrderConfirmed')],
    loose: [],
    http,
  };
  async function section(drawn: ApplicationExchanges): Promise<Document> {
    window = new Window({ url: 'http://localhost/applications/Acme/' });
    window.document.write(mapPageOf({ services: [], chains: [], exchanges: drawn, arrows: [] }));
    await window.happyDOM.waitUntilComplete();
    return window.document as unknown as Document;
  }

  it('ranks a caller before the service it calls', () => {
    const column = new Map(exchangeLayout(withHttp).map(({ name, rank }) => [name, rank]));

    expect(column.get('orders')!).toBeLessThan(column.get('catalog')!);
    expect(column.get('orders')!).toBeLessThan(column.get('inventory')!);
    expect(column.get('shipping')!).toBeLessThan(column.get('customers')!);
  });

  it('names the routes of each HTTP arrow beside it, over no other label and no service', () => {
    const { nodes, arrows, calls } = exchangeGeometry(withHttp);
    type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
    const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    const ends = calls.flatMap((call) => (call.api === undefined ? [] : [{ name: call.system!, ...call.api }]));
    const labels = [...arrows.flatMap((arrow) => (arrow.label === undefined ? [] : [{ name: arrow.eventId, ...arrow.label }])), ...calls.map((call) => ({ ...call.label, name: call.label.text })), ...ends];
    const crossed = labels.flatMap((label, index) => [
      ...labels.slice(index + 1).filter((other) => overlap(label, other)).map((other) => `${label.name} × ${other.name}`),
      ...nodes.filter((node) => overlap(label, node)).map((node) => `${label.name} × ${node.name}`),
    ]);

    expect(calls.map((call) => call.label.text)).toEqual(['GET /products/:sku', 'POST /reservations', 'GET /health', 'POST /refunds', 'DELETE /labels/:trackingNum…', 'GET /status']);
    expect(crossed).toEqual([]);
  });

  it("rates an arrow by what the called service's own tests play of its routes, drawing a route none plays as unproven", async () => {
    const [toCatalog, toInventory] = http.links;
    const rated: ApplicationExchanges = {
      ...withHttp,
      http: { ...http, links: [{ ...toCatalog!, unplayed: [] }, { ...toInventory!, unplayed: [toInventory!.routes[1]!] }, ...http.links.slice(2)] },
    };
    const document = await section(rated);
    const calls = document.querySelectorAll('.map .call');
    const told = () => Array.from(document.querySelectorAll('#amapArrow .amap-proof p')).map((line) => line.textContent);

    (calls[1] as unknown as HTMLElement).dispatchEvent(new window!.Event('click') as unknown as Event);
    expect(told()).toEqual([
      'Fiabilité du lien : faible',
      'Méthode : routes appelées et déclarées par le service appelé, pas toutes jouées par ses tests',
      "inventory déclare cette route que orders appelle, mais aucun de ses tests ne la joue : POST /releases. Le lien repose sur la déclaration de l'API, aucun test de inventory ne le valide.",
    ]);
    expect(calls[1]?.classList.contains('unproven')).toBe(true);

    (calls[0] as unknown as HTMLElement).dispatchEvent(new window!.Event('click') as unknown as Event);
    expect(told()[0]).toBe('Fiabilité du lien : moyenne');
    expect(told()[2]).toBe(
      'orders appelle ces routes dans ses tests, catalog les déclare et ses tests les jouent ; les corps envoyés ne sont pas encore comparés à ceux que reçoivent les scénarios de catalog.',
    );
    expect(calls[0]?.classList.contains('unproven')).toBe(false);
  });

  it("rates an arrow whose called service's last run measured nothing as not measured, never as unplayed, and says why", async () => {
    const [toCatalog, toInventory] = http.links;
    const rated: ApplicationExchanges = {
      ...withHttp,
      http: {
        ...http,
        links: [
          { ...toCatalog!, unplayed: [], unmeasured: { routes: toCatalog!.routes, why: { cause: 'unrecordedCalls' } } },
          { ...toInventory!, unplayed: [], unmeasured: { routes: [toInventory!.routes[1]!], why: { cause: 'partialRun', played: 1, total: 24 } } },
          ...http.links.slice(2),
        ],
      },
    };
    const document = await section(rated);
    const calls = document.querySelectorAll('.map .call');
    const told = () => Array.from(document.querySelectorAll('#amapArrow .amap-proof p')).map((line) => line.textContent);
    const marks = () => Array.from(document.querySelectorAll('#amapArrow .call-routes li')).map((line) => line.getAttribute('class'));

    (calls[0] as unknown as HTMLElement).dispatchEvent(new window!.Event('click') as unknown as Event);
    expect(told()).toEqual([
      'Fiabilité du lien : non mesurée',
      "Méthode : routes appelées et déclarées par le service appelé, mais son dernier run était partiel ou n'a pas observé les routes que ses tests appellent (son adresse manque dans back({ baseUrl }))",
      "catalog déclare cette route que orders appelle : GET /products/:sku. Comme les appels de catalog ne sont pas relevés, son dernier run ne permet pas de savoir si ses tests la jouent. Pour les relever, définissez le champ baseUrl de back() dans l'init.ts de catalog : back({ baseUrl }).",
    ]);
    expect(marks()).toEqual(['unmeasured']);
    expect(calls[0]?.classList.contains('unmeasured')).toBe(true);
    expect(calls[0]?.classList.contains('unproven')).toBe(false);

    (calls[1] as unknown as HTMLElement).dispatchEvent(new window!.Event('click') as unknown as Event);
    expect(told()[2]).toBe(
      "inventory déclare cette route que orders appelle : POST /releases. Son dernier run n'a joué que 1 de ses 24 scénarios, et ceux-là ne la jouent pas : les autres la jouent peut-être. Relancez la suite complète de inventory.",
    );
    expect(marks()).toEqual(['played', 'unmeasured never']);
    expect(document.querySelector('.map-legend i.unmeasured-call')).not.toBeNull();
  });

  it("says on its box that a service's calls are not measured, its infra giving no address of the application", async () => {
    const unrecorded: ApplicationExchanges = { ...exchanges, services: exchanges.services.map((one) => (one.name === 'api' ? { ...one, unrecordedCalls: true as const } : one)) };
    const api = (await section(unrecorded)).querySelector('.map .node[data-service="api"]');

    expect(api?.querySelector('.node-sub')?.textContent).toBe('émet 0 · reçoit 0 · appels non mesurés');
    expect(api?.querySelector('title')?.textContent).toBe(
      "api : les appels que ses tests lui adressent ne sont pas observés, si bien que la carte n'affiche pas les routes qu'ils jouent. Pour les observer, définissez le champ baseUrl de back() dans l'init.ts de api : back({ baseUrl }).",
    );
  });

  it('draws an arrow per service called, the suspect one apart, and an external API outside the services', async () => {
    const document = await section(withHttp);

    expect(
      Array.from(document.querySelectorAll('.map .call')).map(
        (call) => `${call.getAttribute('class')}:${call.getAttribute('data-from')}>${call.getAttribute('data-to') ?? call.getAttribute('data-system') ?? call.getAttribute('data-candidates')}`,
      ),
    ).toEqual(['call link:orders>catalog', 'call link:orders>inventory', 'call suspect:shipping>customers', 'call outside:orders>payments', 'call outside:orders>carrier', 'call ambiguous:shipping>catalog,customers']);
    expect(document.querySelector('.map .call-out')?.textContent).toBe('payments');
  });

  it('draws an ambiguous call to a question among the services, and lights on a click the services it may reach', async () => {
    const document = await section(withHttp);
    const doubt = document.querySelector('.map .call.ambiguous') as unknown as HTMLElement;

    expect(document.querySelector('.map .api.ambiguous .call-out')?.textContent).toBe('? 2 services');
    doubt.dispatchEvent(new window!.Event('click') as unknown as Event);
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('shipping → ?');
    expect(document.querySelector('#amapArrow > p')?.textContent).toBe(
      'shipping appelle ces routes ; catalog, customers les servent tous, et rien ne dit lequel l\'appel atteint : la carte ne peut pas tracer la flèche.',
    );
    expect(Array.from(document.querySelectorAll('.map .node.path')).map((node) => node.getAttribute('data-service')).sort()).toEqual(['catalog', 'customers', 'shipping']);
  });

  it('tells the routes of an arrow when clicked, with what the run saw of each', async () => {
    const document = await section(withHttp);
    const calls = document.querySelectorAll('.map .call');

    (calls[1] as unknown as HTMLElement).dispatchEvent(new window!.Event('click') as unknown as Event);
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('orders → inventory');
    expect(Array.from(document.querySelectorAll('#amapArrow > p')).map((said) => said.textContent)).toEqual(["Les tests de orders appellent ces routes, qu'il attend de inventory ; inventory les sert."]);
    expect(Array.from(document.querySelectorAll('#amapArrow .amap-proof p')).map((line) => line.textContent)).toEqual([
      'Fiabilité du lien : moyenne',
      'Méthode : routes appelées et servies',
      'orders appelle ces routes dans ses tests et inventory les sert ; les corps envoyés ne sont pas encore comparés à ceux que reçoivent les scénarios de inventory.',
    ]);
    expect(Array.from(document.querySelectorAll('#amapArrow .call-routes li')).map((line) => line.textContent)).toEqual([
      'POST /reservations · 1 appel dans 1 scénario',
      'POST /releases · jamais appelée pendant le run',
    ]);
    expect(calls[1]?.classList.contains('path')).toBe(true);

    (calls[2] as unknown as HTMLElement).dispatchEvent(new window!.Event('click') as unknown as Event);
    expect(Array.from(document.querySelectorAll('#amapArrow > p')).map((said) => said.textContent)[1]).toBe(
      'Rien que des routes génériques : customers les sert peut-être par coïncidence, sans que shipping en dépende.',
    );

    (calls[3] as unknown as HTMLElement).dispatchEvent(new window!.Event('click') as unknown as Event);
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('payments');
    expect(document.querySelector('#amapArrow > p')?.textContent).toBe("orders appelle payments sur ces routes ; aucun service de l'application ne les sert : une API externe.");
  });

  it('lights every arrow of the flow a call starts, and tells it step by step', async () => {
    const flows = [
      [
        { arrow: 0, route: route('catalog', 'GET /products/:sku'), useCases: ['Read a product'], depth: 0 },
        { arrow: 2, route: route('platform', 'GET /health'), useCases: [], depth: 1 },
      ],
      [],
      [],
      [],
      [],
    ];
    const document = await section({ ...withHttp, http: { ...withHttp.http!, flows } });
    const calls = document.querySelectorAll('.map .call');

    (calls[0] as unknown as HTMLElement).dispatchEvent(new window!.Event('click') as unknown as Event);
    expect(Array.from(document.querySelectorAll('.map .call.path')).map((call) => call.getAttribute('data-call'))).toEqual(['0', '2']);
    expect(document.querySelector('#amapArrow .call-flow-title')?.textContent).toBe("Ce que cet appel peut lancer, d'après les use cases qui servent ses routes");
    expect(Array.from(document.querySelectorAll('#amapArrow .call-flow li')).map((step) => step.textContent)).toEqual([
      'orders → catalog · GET /products/:sku · use case « Read a product »',
      'shipping → customers · GET /health',
    ]);
  });

  it('names every route of an arrow beside it, lights those its flow takes, keeps one route once its name is clicked, and folds back on a second click', async () => {
    const flows = [
      [],
      [
        { arrow: 1, route: route('inventory', 'POST /reservations'), useCases: ['Reserve'], depth: 0 },
        { arrow: 2, route: route('platform', 'GET /health'), useCases: [], depth: 1 },
        { arrow: 1, route: route('inventory', 'POST /releases'), useCases: ['Release'], depth: 0 },
      ],
      [],
      [],
      [],
    ];
    const document = await section({ ...withHttp, http: { ...withHttp.http!, flows } });
    const routesOf = (arrow: string, state = '') => Array.from(document.querySelectorAll(`.map .routes[data-call="${arrow}"] .route${state}`)).map((line) => line.getAttribute('data-route'));

    expect(routesOf('1', ':not(.beyond)')).toEqual(['POST /reservations', 'POST /releases']);
    expect(document.querySelector('.map .call[data-call="1"] > text')).toBeNull();
    (document.querySelector('.map .call[data-call="1"]') as unknown as HTMLElement).dispatchEvent(new window!.Event('click') as unknown as Event);
    expect(routesOf('1', '.path')).toEqual(['POST /reservations', 'POST /releases']);

    (document.querySelector('.map .route[data-route="POST /releases"]') as unknown as HTMLElement).dispatchEvent(new window!.Event('click') as unknown as Event);
    expect(routesOf('1', '.path')).toEqual(['POST /releases']);
    expect(Array.from(document.querySelectorAll('.map .call.path')).map((call) => call.getAttribute('data-call'))).toEqual(['1']);
    expect(Array.from(document.querySelectorAll('#amapArrow .call-flow li.lit')).map((step) => step.textContent)).toEqual(['orders → inventory · POST /releases · use case « Release »']);

    (document.querySelector('.map .route[data-route="POST /releases"]') as unknown as HTMLElement).dispatchEvent(new window!.Event('click') as unknown as Event);
    expect(routesOf('1', '.path')).toEqual([]);
    expect(document.querySelectorAll('.map .call.path')).toHaveLength(0);
    expect(document.getElementById('amapArrow')?.hidden).toBe(true);
  });

  it('names in place of the last route shown a route past the room that its flow lights', async () => {
    const paths = ['/a', '/b', '/c', '/d', '/e', '/f', '/g', '/h'];
    const busy: ApplicationExchanges = {
      ...withHttp,
      http: {
        ...withHttp.http!,
        links: [{ fromService: 'orders', toService: 'catalog', routes: paths.map((path) => route('catalog', `GET ${path}`)), suspect: false }],
        outside: [],
        ambiguous: [],
        flows: [[{ arrow: 0, route: route('catalog', 'GET /h'), useCases: ['Read h'], depth: 0 }]],
      },
    };
    const document = await section(busy);
    const click = (selector: string) => (document.querySelector(selector) as unknown as HTMLElement).dispatchEvent(new window!.Event('click', { bubbles: true }) as unknown as Event);
    const shownRoutes = () => Array.from(document.querySelectorAll('.map .routes[data-call="0"] .route:not(.beyond)')).map((line) => line.getAttribute('data-route'));
    const yOf = (written: string) => document.querySelector(`.map .route[data-route="${written}"] text`)?.getAttribute('y');
    const lastY = yOf('GET /f');

    click('.map .call[data-call="0"]');
    expect(shownRoutes()).toEqual(['GET /a', 'GET /b', 'GET /c', 'GET /d', 'GET /e', 'GET /h']);
    expect(yOf('GET /h')).toBe(lastY);

    click('.map .edge');
    expect(shownRoutes()).toEqual(['GET /a', 'GET /b', 'GET /c', 'GET /d', 'GET /e', 'GET /f']);
    expect(yOf('GET /f')).toBe(lastY);
  });

  describe('the whole list of a busy arrow, over the map from its line more', () => {
    const paths = ['/a', '/b', '/c', '/d', '/e', '/f', '/g', '/categories/:category/products'];
    const busy: ApplicationExchanges = {
      ...withHttp,
      http: {
        ...withHttp.http!,
        links: [{ fromService: 'orders', toService: 'catalog', routes: paths.map((path) => route('catalog', `GET ${path}`)), suspect: false }],
        outside: [],
        ambiguous: [],
        flows: [
          [
            { arrow: 0, route: route('catalog', 'GET /b'), useCases: ['Read b'], depth: 0 },
            { arrow: 0, route: route('catalog', 'GET /g'), useCases: ['Read g'], depth: 0 },
          ],
        ],
      },
    };
    const list = (document: Document) => document.getElementById('amapRoutes') as HTMLElement;
    const more = (document: Document) => document.querySelector('.map .routes-more') as unknown as HTMLElement;
    const listed = (document: Document, state = '') => Array.from(list(document).querySelectorAll(`button${state}`)).map((item) => item.textContent);
    const press = (document: Document, key: string, on: EventTarget = document) => on.dispatchEvent(new window!.KeyboardEvent('keydown', { key, bubbles: true }) as unknown as Event);

    it('lists every route whole, under the names of the services it links, and leaves the side panel shut', async () => {
      const document = await section(busy);

      more(document).dispatchEvent(new window!.Event('click', { bubbles: true }) as unknown as Event);
      expect(list(document).hidden).toBe(false);
      expect(list(document).querySelector('h4')?.textContent).toBe('orders → catalog');
      expect(listed(document)).toEqual(paths.map((path) => `GET ${path}`));
      expect(document.getElementById('amapArrow')?.hidden).toBe(true);

      more(document).dispatchEvent(new window!.Event('click', { bubbles: true }) as unknown as Event);
      expect(list(document).hidden).toBe(true);
    });

    it('picks a route as its name on the map would, and goes', async () => {
      const document = await section(busy);
      more(document).dispatchEvent(new window!.Event('click', { bubbles: true }) as unknown as Event);

      (list(document).querySelector('button[data-route="GET /g"]') as HTMLElement).click();
      expect(list(document).hidden).toBe(true);
      expect(document.getElementById('amapArrow')?.hidden).toBe(false);
      expect(Array.from(document.querySelectorAll('.map .routes[data-call="0"] .route.path')).map((line) => line.getAttribute('data-route'))).toEqual(['GET /g']);
    });

    it('marks the routes a lit flow takes', async () => {
      const document = await section(busy);
      (document.querySelector('.map .call[data-call="0"]') as unknown as HTMLElement).dispatchEvent(new window!.Event('click', { bubbles: true }) as unknown as Event);

      more(document).dispatchEvent(new window!.Event('click', { bubbles: true }) as unknown as Event);
      expect(listed(document, '.lit')).toEqual(['GET /b', 'GET /g']);
    });

    it('opens from the keyboard on its first route, and goes on Escape before the side panel folds', async () => {
      const document = await section(busy);
      (document.querySelector('.map .call[data-call="0"]') as unknown as HTMLElement).dispatchEvent(new window!.Event('click', { bubbles: true }) as unknown as Event);

      press(document, 'Enter', more(document));
      expect(document.activeElement?.textContent).toBe('GET /a');
      press(document, 'ArrowDown', document.activeElement!);
      expect(document.activeElement?.textContent).toBe('GET /b');
      press(document, 'Escape');
      expect(list(document).hidden).toBe(true);
      expect(document.getElementById('amapArrow')?.hidden).toBe(false);
    });

    it('goes when the map is zoomed or pressed elsewhere', async () => {
      const document = await section(busy);
      more(document).dispatchEvent(new window!.Event('click', { bubbles: true }) as unknown as Event);

      (document.querySelector('[data-zoom="in"]') as HTMLElement).click();
      expect(list(document).hidden).toBe(true);

      more(document).dispatchEvent(new window!.Event('click', { bubbles: true }) as unknown as Event);
      document.querySelector('.map .node')!.dispatchEvent(new window!.Event('pointerdown', { bubbles: true }) as unknown as Event);
      expect(list(document).hidden).toBe(true);
    });
  });

  it('cuts a long route in its name, said whole when hovered', async () => {
    const long: ApplicationExchanges = {
      ...withHttp,
      http: { ...http, links: [{ fromService: 'orders', toService: 'catalog', routes: [route('catalog', 'GET /tags'), route('catalog', 'GET /categories/:category/products')], suspect: false }], outside: [], ambiguous: [] },
    };
    const document = await section(long);
    const line = document.querySelector('.map .route[data-route="GET /categories/:category/products"]');

    expect(line?.querySelector('text')?.textContent).toBe('GET /categories/:category/p…');
    expect(line?.querySelector('title')?.textContent).toBe('GET /categories/:category/products');
  });

  it('still tells a message when its arrow is clicked, beside the HTTP ones', async () => {
    const document = await section(withHttp);

    (document.querySelector('.map .edge') as unknown as HTMLElement).dispatchEvent(new window!.Event('click') as unknown as Event);
    expect(document.querySelector('#amapArrow h3')?.textContent).toBe('OrderConfirmed');
  });

  it('keeps behind a warning button, counted, the routes several services serve, which no arrow carries', async () => {
    const document = await section(withHttp);
    const button = document.getElementById('amapFlagsButton') as unknown as HTMLElement;
    const panel = document.getElementById('amapArrow') as unknown as HTMLElement;

    expect(button.textContent).toBe('⚠ 1');
    expect(document.querySelector('.amap-bar #amapFlagsButton')).toBe(button);
    expect(button.getAttribute('title')).toBe("1 point de la carte à vérifier : ce qu'elle ne sait pas dessiner");
    expect((document.getElementById('amapFlags') as unknown as HTMLElement).hidden).toBe(true);
    button.click();
    expect(Array.from(panel.querySelectorAll('.map-flags li')).map((item) => item.textContent)).toEqual([
      'GET /status, que shipping attend de platform, est servie par catalog, customers : aucune flèche ne la porte.',
    ]);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    button.click();
    expect(panel.hidden).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('hides the warning button while the messages alone are shown: what it lists are HTTP routes', async () => {
    const document = await section(withHttp);

    (document.querySelector('.amap-kinds button[data-kind="event"]') as unknown as HTMLElement).click();
    expect((document.getElementById('amapFlagsButton') as unknown as HTMLElement).hidden).toBe(true);
  });

  it('flags an external API named like a service of the application: a prefix or a mount point keeps the map from linking them', async () => {
    const paymentsInside = { ...withHttp, services: [...withHttp.services, service('payments')] };
    const document = await section(paymentsInside);
    const button = document.getElementById('amapFlagsButton') as unknown as HTMLElement;

    expect(button.textContent).toBe('⚠ 2');
    button.click();
    expect(Array.from(document.querySelectorAll('#amapArrow .map-flags h3')).map((title) => title.textContent)).toEqual([
      'Routes servies par plusieurs services',
      "Appels vers un service de l'application que la carte ne relie pas",
    ]);
    expect(Array.from(document.querySelectorAll('#amapArrow .map-flags li')).map((item) => item.textContent)).toContain(
      "orders appelle payments, un service de l'application, sur des routes qu'il ne sert pas telles quelles (POST /refunds) : un préfixe devant ses routes ? un point de montage à déclarer ?",
    );
  });

  it('knows a service by its name without its npm scope, as the map names it', async () => {
    const scoped = { ...withHttp, http: { ...http, ambiguous: [] }, services: [...withHttp.services, service('@acme/payments')] };

    expect((await section(scoped)).getElementById('amapFlagsButton')?.textContent).toBe('⚠ 1');
  });

  it('shows no warning button on a map with nothing to check, and folds the list on Escape', async () => {
    expect((await section({ ...withHttp, http: { ...http, ambiguous: [] } })).getElementById('amapFlagsButton')).toBeNull();
    const document = await section(withHttp);

    (document.getElementById('amapFlagsButton') as unknown as HTMLElement).click();
    document.dispatchEvent(new window!.KeyboardEvent('keydown', { key: 'Escape' }) as unknown as Event);
    expect((document.getElementById('amapArrow') as unknown as HTMLElement).hidden).toBe(true);
  });

  it('names last, greyed, the route of an arrow the run never called, whatever the order it was declared in', async () => {
    const releasedFirst: ApplicationHttp = { ...http, links: [{ fromService: 'orders', toService: 'inventory', routes: [...http.links[1]!.routes].reverse(), suspect: false }] };
    const document = await section({ ...withHttp, http: releasedFirst });
    const stacked = Array.from(document.querySelectorAll('.routes.link .route')).map((line) => [line.getAttribute('data-route'), line.classList.contains('never')]);

    expect(stacked).toEqual([
      ['POST /reservations', false],
      ['POST /releases', true],
    ]);
  });

  it('keys the greyed routes only where a label of several routes names one', async () => {
    const legend = (document: Document) => Array.from(document.querySelectorAll('.map-legend i')).map((key) => key.getAttribute('class') ?? 'edge');
    const allCalled: ApplicationHttp = { ...http, links: [http.links[0]!, http.links[2]!] };

    expect(legend(await section({ ...withHttp, http: allCalled }))).not.toContain('never-called');
  });

  it('explains the HTTP arrows in the key of the map, only where the map draws them', async () => {
    const legend = (document: Document) => Array.from(document.querySelectorAll('.map-legend i')).map((key) => key.getAttribute('class') ?? 'edge');

    expect(legend(await section(withHttp))).toEqual(['edge', 'call', 'suspect', 'outside', 'ambiguous', 'never-called']);
    expect(legend(await section(exchanges))).toEqual(['edge', 'loose', 'grey']);
  });

  it('keys a message arrow or a service without run only where the map draws one', async () => {
    const legend = (document: Document) => Array.from(document.querySelectorAll('.map-legend i')).map((key) => key.getAttribute('class') ?? 'edge');

    expect(legend(await section({ ...withHttp, edges: [] }))).toEqual(['call', 'suspect', 'outside', 'ambiguous', 'never-called']);
  });
});

describe('the routes a service plays for a service that no service of the application calls', () => {
  const invoice = { method: 'POST', path: '/orders/{id}/invoice', scenarios: ['invoice.feature:4|invoice'] };
  const refund = { method: 'POST', path: '/orders/{id}/refund', scenarios: ['refund.feature:4|refund'] };
  const uncalled: ApplicationExchanges = {
    services: [service('storefront'), service('orders')],
    edges: [],
    loose: [],
    http: { links: [], outside: [], ambiguous: [], spread: [], flows: [], uncalled: [{ toService: 'orders', routes: [invoice, refund] }] },
  };

  it('draws an arrow into the service from an unknown caller above the services, named by its first route', () => {
    const { nodes, uncalled: drawn } = exchangeGeometry(uncalled);
    const orders = nodes.find((node) => node.name === 'orders')!;

    expect(drawn.map((arrow) => arrow.toService)).toEqual(['orders']);
    expect(drawn[0]?.label.text).toBe('POST /orders/{id}/invoice +1');
    expect(drawn[0]!.source.y + drawn[0]!.source.height).toBeLessThanOrEqual(orders.y);
  });

  it('marks the arrow as HTTP, its caller a question, and keys it in the legend', () => {
    window = new Window();
    window.document.body.innerHTML = drawnMap(uncalled, 'en');
    const arrow = window.document.querySelector('.uncalled[data-uncalled="0"]');

    expect(arrow?.getAttribute('data-to')).toBe('orders');
    expect(window.document.querySelector('.source.unknown.caller text')?.textContent).toBe('?');
    expect((textsIn(mapLegendOf(uncalled, []), 'en') as LegendItem<string>[]).find((item) => item.mark === 'uncalled')).toEqual({
      mark: 'uncalled',
      text: 'a route a service plays for another service, with no tested caller in the application',
      kind: 'http',
    });
  });
});

