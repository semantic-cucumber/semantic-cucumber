import { describe, expect, it } from 'vitest';
import type { ServiceRoutes } from '../../../../src/model/judgements/application/http-links';
import { exchangesOf, groupingHintOf, serviceEventsOf, serviceExchangesOf, type ServiceEvents } from '../../../../src/model/judgements/application/application-exchanges';

const events = (name: string, emitted: string[], received: [string, number][] = []): ServiceEvents => ({ name, emitted, received: received.map(([id, scenarios]) => ({ id, scenarios })) });

describe("a service's events, read from its frozen model", () => {
  it('are those it emits and those it receives, with the scenarios that receive each', () => {
    expect(serviceEventsOf('stock', { emittedEvents: ['OrderConfirmed'], events: [{ id: 'OrderPlaced', scenarios: 3, topic: 'orders' }] })).toEqual(events('stock', ['OrderConfirmed'], [['OrderPlaced', 3]]));
  });

  it('keep the emitter the receiver declares for an event, when it declares one', () => {
    expect(serviceEventsOf('stock', { events: [{ id: 'PriceChanged', scenarios: 1, producer: 'pricing' }, { id: 'Restocked', scenarios: 2, producer: '' }] })?.received).toEqual([
      { id: 'PriceChanged', scenarios: 1, producer: 'pricing' },
      { id: 'Restocked', scenarios: 2 },
    ]);
  });

  it('add what the run measured the service received to what it declares, once', () => {
    const model = { events: [{ id: 'OrderShipped', scenarios: 2 }], fedEvents: [{ id: 'mute', scenarios: 1 }, { id: 'OrderShipped', scenarios: 4 }] };

    expect(serviceEventsOf('notifications', model)?.received).toEqual([
      { id: 'OrderShipped', scenarios: 2 },
      { id: 'mute', scenarios: 1 },
    ]);
  });

  it('are none without a model, and none of what an older model lacks', () => {
    expect(serviceEventsOf('stock', undefined)).toBeUndefined();
    expect(serviceEventsOf('stock', {})).toEqual(events('stock', []));
  });
});

describe("an application's exchanges", () => {
  it('join an event emitted by a service to the service that receives it, under the names the server lists', () => {
    const exchanges = exchangesOf([
      { name: 'inventory', events: events('model name, not used', ['OrderConfirmed']) },
      { name: 'notifications', events: events('notifications', [], [['OrderConfirmed', 4]]) },
    ]);

    expect(exchanges.edges).toEqual([{ eventId: 'OrderConfirmed', fromService: 'inventory', toService: 'notifications', toScenarios: 4 }]);
    expect(exchanges.loose).toEqual([]);
  });

  it('call loose an event no service of the application receives — once, however often emitted', () => {
    const exchanges = exchangesOf([{ name: 'inventory', events: events('inventory', ['StockShortage', 'StockShortage']) }]);

    expect(exchanges.loose).toEqual([{ eventId: 'StockShortage', fromService: 'inventory' }]);
  });

  it('join the HTTP routes a service expects to the service that serves them, once a model tells routes', () => {
    const exchanges = exchangesOf([
      { name: 'orders', ...serviceExchangesOf('orders', { apis: [{ system: 'catalog:products', backend: 'catalog', endpoints: [{ key: 'catalog:products:read', method: 'GET', path: '/products/:sku' }] }] }) },
      { name: 'catalog', ...serviceExchangesOf('catalog', { http: { routes: [{ method: 'GET', path: '/products/{sku}' }] } }) },
    ]);

    expect(exchanges.http?.links.map(({ fromService, toService }) => `${fromService} → ${toService}`)).toEqual(['orders → catalog']);
  });

  it('bring in from outside an event a service receives that no service of the application emits, by receiver and declared emitter', () => {
    const received = (name: string, ...ids: [string, string?][]): ServiceEvents => ({ name, emitted: [], received: ids.map(([id, producer]) => ({ id, scenarios: 1, ...(producer === undefined ? {} : { producer }) })) });
    const exchanges = exchangesOf([
      { name: 'inventory', events: events('inventory', ['OrderConfirmed']) },
      { name: 'notifications', events: received('notifications', ['OrderConfirmed', 'inventory'], ['PriceChanged', 'pricing'], ['PriceDropped', 'pricing'], ['PriceChanged', 'pricing'], ['NewsletterAsked']) },
      { name: 'shipping', events: received('shipping', ['PriceChanged', 'pricing']) },
    ]);

    expect(exchanges.incoming).toEqual([
      { toService: 'notifications', producer: 'pricing', eventIds: ['PriceChanged', 'PriceDropped'] },
      { toService: 'notifications', eventIds: ['NewsletterAsked'] },
      { toService: 'shipping', producer: 'pricing', eventIds: ['PriceChanged'] },
    ]);
  });

  it('bring an event in from the service a declared emitter names without its npm scope, when one service alone bears that name', () => {
    const receivesCancellation = { name: '@shop/shipping', events: { name: '@shop/shipping', emitted: [], received: [{ id: 'OrderCancelled', scenarios: 1, producer: 'orders' }] } };

    expect(exchangesOf([{ name: '@shop/orders' }, receivesCancellation]).incoming).toEqual([{ toService: '@shop/shipping', producer: '@shop/orders', eventIds: ['OrderCancelled'] }]);
    expect(exchangesOf([{ name: '@shop/orders' }, { name: '@legacy/orders' }, receivesCancellation]).incoming?.[0]?.producer).toBe('orders');
    expect(exchangesOf([{ name: '@shop/billing' }, receivesCancellation]).incoming?.[0]?.producer).toBe('orders');
  });

  it('tell no HTTP where no model does', () => {
    expect(exchangesOf([{ name: 'messaging' }]).http).toBeUndefined();
  });

  it('keep a service without a run on the map, unmeasured', () => {
    expect(exchangesOf([{ name: 'messaging' }]).services).toEqual([{ name: 'messaging', measured: false, emits: 0, receives: 0 }]);
  });

  it('tell a service whose calls were not recorded, and a service whose run of reference played part of the suite', () => {
    const http = (unmeasured: NonNullable<NonNullable<Parameters<typeof exchangesOf>[0][number]['http']>['unmeasured']>) => ({ served: [], expected: [], unmeasured });

    const [unrecorded, partial, registered] = exchangesOf([
      { name: 'orders', http: http({ cause: 'unrecordedCalls' }) },
      { name: 'shipping', http: http({ cause: 'partialRun', played: 1, total: 24 }) },
      { name: 'storefront', http: http({ cause: 'partialRun', played: 1, total: 24 }), partial: { played: 3, total: 211 } },
    ]).services;

    expect(unrecorded).toMatchObject({ name: 'orders', unrecordedCalls: true });
    expect(unrecorded).not.toHaveProperty('partial');
    expect(partial).not.toHaveProperty('partial');
    expect(registered).toMatchObject({ partial: { played: 3, total: 211 } });
  });
});

describe('the grouping hint of the rail', () => {
  const at = (name: string): string => `/work/${name}`;
  const project = (name: string, own: { application?: string; events?: ServiceEvents; path?: string }) => ({ path: at(name), name, ...own });

  it('offers the whole chain of projects linked by events, not one pair after another', () => {
    expect(
      groupingHintOf([
        project('orders', { events: events('orders', ['stockLevelsUpdated'], [['StockLevelsUpdated', 1], ['StockLevelsCreated', 1]]) }),
        project('catalog', { events: events('catalog', ['StockLevelsUpdated', 'StockLevelsCreated']) }),
        project('storefront', { events: events('storefront', [], [['stockLevelsUpdated', 1]]) }),
        project('tool', { events: events('tool', []) }),
      ]),
    ).toEqual({
      projects: [at('orders'), at('catalog'), at('storefront')],
      ticked: [at('orders'), at('catalog'), at('storefront')],
      events: ['stockLevelsUpdated', 'StockLevelsUpdated', 'StockLevelsCreated'],
      routes: [],
    });
  });

  it('offers to join the application the chain reaches, ticking only the projects of none', () => {
    expect(
      groupingHintOf([
        project('orders', { application: 'Acme', events: events('orders', ['CustomerDeleted']) }),
        project('customers', { events: events('customers', [], [['CustomerDeleted', 2]]) }),
      ]),
    ).toEqual({ projects: [at('orders'), at('customers')], ticked: [at('customers')], events: ['CustomerDeleted'], routes: [], application: 'Acme' });
  });

  it('does not run through a project of an application to the partners it has on its other side', () => {
    const hint = groupingHintOf([
      project('user', { events: events('user', ['CustomerDeleted']) }),
      project('api', { application: 'Acme', events: events('api', ['Pushed'], [['CustomerDeleted', 1]]) }),
      project('other', { events: events('other', [], [['Pushed', 1]]) }),
    ]);

    expect(hint?.projects).toEqual([at('user'), at('api')]);
  });

  it("offers, on a project's page, a chain that project is on, and none when it is on none", () => {
    const projects = [
      project('orders', { events: events('orders', ['OrderPlaced']) }),
      project('stock', { events: events('stock', [], [['OrderPlaced', 1]]) }),
      project('user', { events: events('user', ['CustomerDeleted']) }),
      project('api', { events: events('api', [], [['CustomerDeleted', 2]]) }),
      project('tool', { events: events('tool', []) }),
    ];

    expect(groupingHintOf(projects, { involving: at('api') })?.projects).toEqual([at('user'), at('api')]);
    expect(groupingHintOf(projects, { involving: at('stock') })?.projects).toEqual([at('orders'), at('stock')]);
    expect(groupingHintOf(projects, { involving: at('tool') })).toBeUndefined();
  });

  it('leaves alone two projects each in an application of their own, and two of the same', () => {
    const across = [project('api', { application: 'A', events: events('api', ['Pushed']) }), project('front', { application: 'B', events: events('front', [], [['Pushed', 1]]) })];
    expect(groupingHintOf(across)).toBeUndefined();
    expect(groupingHintOf(across.map((member) => ({ ...member, application: 'A' })))).toBeUndefined();
  });
});

describe('a grouping hint over projects of one name', () => {
  const copy = { path: '/work/copy/api', name: 'api', application: 'Acme', events: events('api', ['CustomerDeleted']) };
  const repository = { path: '/repositories/api', name: 'api', events: events('api', ['CustomerDeleted']) };
  const mail = { path: '/work/mail', name: 'mail', application: 'Acme', events: events('mail', [], [['CustomerDeleted', 1]]) };

  it('offers nothing when the only project to bring in is named like one already in the application: a copy, not a service', () => {
    expect(groupingHintOf([copy, repository, mail])).toBeUndefined();
  });

  it('keeps each project apart by its path, the one of no application offered to join, left unticked while another outside bears its name', () => {
    const elsewhere = { path: '/elsewhere/api', name: 'api', application: 'Other', events: events('api', []) };

    expect(groupingHintOf([elsewhere, repository, mail])).toEqual({ projects: [repository.path, mail.path], ticked: [], events: ['CustomerDeleted'], routes: [], application: 'Acme' });
  });

  it('offers the chain when it brings in a project of its own beside the copy', () => {
    const billing = { path: '/work/billing', name: 'billing', events: events('billing', [], [['CustomerDeleted', 1]]) };

    expect(groupingHintOf([copy, repository, mail, billing])?.ticked).toEqual([billing.path]);
  });

  it('ticks a project of no application when no other project bears its name', () => {
    const alone = { ...repository, name: 'api-repository' };

    expect(groupingHintOf([copy, alone, mail])?.ticked).toEqual([alone.path]);
  });
});

describe('a grouping hint the user refused', () => {
  const orders = { path: '/work/orders', name: 'orders', events: events('orders', ['OrderPlaced']) };
  const stock = { path: '/work/stock', name: 'stock', events: events('stock', ['StockReserved'], [['OrderPlaced', 1]]) };
  const user = { path: '/work/user', name: 'user', events: events('user', ['CustomerDeleted']) };
  const api = { path: '/work/api', name: 'api', events: events('api', [], [['CustomerDeleted', 1]]) };

  it('is not offered again, the next chain offered in its place', () => {
    expect(groupingHintOf([orders, stock, user, api], { refused: [[orders.path, stock.path]] })?.projects).toEqual([user.path, api.path]);
  });

  it('is offered again once its chain grew past what was refused', () => {
    const shipping = { path: '/work/shipping', name: 'shipping', events: events('shipping', [], [['StockReserved', 1]]) };

    expect(groupingHintOf([orders, stock, shipping], { refused: [[orders.path, stock.path]] })?.projects).toEqual([orders.path, stock.path, shipping.path]);
  });

  it('offers nothing when every chain was refused', () => {
    expect(groupingHintOf([orders, stock], { refused: [[stock.path, orders.path, user.path]] })).toBeUndefined();
  });
});

describe('a grouping hint over projects that call each other', () => {
  const serving = (...paths: string[]): ServiceRoutes => ({ served: paths.map((path) => ({ method: 'GET', path })), expected: [] });
  const calling = (system: string, ...paths: string[]): ServiceRoutes => ({ expected: paths.map((path) => ({ system, method: 'GET', path })) });

  it('offers a project of no application whose routes a service of the application calls, naming the routes', () => {
    const front = { path: '/work/front', name: 'front', application: 'Acme', http: calling('api', '/users/:id', '/orders') };
    const api = { path: '/work/api', name: 'api', http: serving('/users/{id}', '/orders') };

    expect(groupingHintOf([front, api])).toEqual({ projects: [front.path, api.path], ticked: [api.path], events: [], routes: ['GET /users/:id', 'GET /orders'], application: 'Acme' });
  });

  it("does not offer a project that only calls an application's routes: a copy, an example or a bench does too", () => {
    const catalog = { path: '/work/catalog', name: 'catalog', application: 'Acme', http: serving('/products/{sku}') };
    const tutorial = { path: '/tutorials/shop', name: 'shop', http: calling('catalog', '/products/:sku') };

    expect(groupingHintOf([catalog, tutorial])).toBeUndefined();
  });

  it('does not link two projects through generic routes alone', () => {
    const front = { path: '/work/front', name: 'front', http: calling('api', '/health') };
    const api = { path: '/work/api', name: 'api', http: serving('/health') };

    expect(groupingHintOf([front, api])).toBeUndefined();
  });

  it('chains projects linked by events and by calls alike', () => {
    const front = { path: '/work/front', name: 'front', http: calling('api', '/users/:id') };
    const api = { path: '/work/api', name: 'api', events: events('api', ['CustomerDeleted']), http: serving('/users/{id}') };
    const mail = { path: '/work/mail', name: 'mail', events: events('mail', [], [['CustomerDeleted', 1]]) };

    expect(groupingHintOf([front, api, mail])).toMatchObject({ projects: [front.path, api.path, mail.path], events: ['CustomerDeleted'], routes: ['GET /users/:id'] });
  });
});
