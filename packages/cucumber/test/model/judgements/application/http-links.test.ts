import { describe, expect, it } from 'vitest';
import { ambiguousCallsOf, httpArrowsOf, httpLinksOf, isGenericRoute, serviceRoutesOf, type CallHop, type ExpectedRoute, type FlowHop, type ServiceRoutes } from '../../../../src/model/judgements/application/http-links';

const served = (...routes: string[]) => routes.map((route) => ({ method: route.split(' ')[0]!, path: route.split(' ')[1]! }));
const expected = (system: string, route: string, calls?: ExpectedRoute['calls']): ExpectedRoute => ({
  system,
  method: route.split(' ')[0]!,
  path: route.split(' ')[1]!,
  ...(calls === undefined ? {} : { calls }),
});
const service = (name: string, http: ServiceRoutes) => ({ name, http });

describe('the routes a service expects of its systems, put on the services that serve them', () => {
  const demoShop = [
    service('orders', { served: served('POST /orders'), expected: [expected('catalog', 'GET /products/:sku'), expected('inventory', 'POST /reservations'), expected('inventory', 'POST /releases'), expected('payments', 'POST /refunds')] }),
    service('catalog', { served: served('GET /products/{sku}', 'POST /products'), expected: [expected('customers', 'GET /customers/me')] }),
    service('inventory', { served: served('POST /reservations', 'POST /releases', 'GET /stock'), expected: [] }),
    service('customers', { served: served('GET /customers/me'), expected: [] }),
  ];

  it('draws one link per service reached, carrying each route it serves, an OpenAPI parameter matching a path one', () => {
    expect(httpLinksOf(demoShop).links).toEqual([
      { fromService: 'orders', toService: 'catalog', routes: [{ system: 'catalog', method: 'GET', path: '/products/:sku' }], suspect: false },
      {
        fromService: 'orders',
        toService: 'inventory',
        routes: [
          { system: 'inventory', method: 'POST', path: '/reservations' },
          { system: 'inventory', method: 'POST', path: '/releases' },
        ],
        suspect: false,
      },
      { fromService: 'catalog', toService: 'customers', routes: [{ system: 'customers', method: 'GET', path: '/customers/me' }], suspect: false },
    ]);
  });

  it('puts a route no service of the application serves outside the services, under its system', () => {
    expect(httpLinksOf(demoShop).outside).toEqual([{ fromService: 'orders', system: 'payments', routes: [{ system: 'payments', method: 'POST', path: '/refunds' }], sure: true }]);
  });

  it('is not sure a route is outside while a service of the application does not publish its routes', () => {
    const outside = httpLinksOf([...demoShop, service('shipping', { expected: [] })]).outside;

    expect(outside.map(({ system, sure }) => `${system}:${sure}`)).toEqual(['payments:false']);
  });

  it('draws no link for a route two services serve: it tells them, and the route stays off the map', () => {
    const application = httpLinksOf([
      service('orders', { served: [], expected: [expected('platform', 'GET /health'), expected('catalog', 'GET /products/:sku')] }),
      service('catalog', { served: served('GET /health', 'GET /products/{sku}'), expected: [] }),
      service('customers', { served: served('GET /health'), expected: [] }),
    ]);

    expect(application.ambiguous).toEqual([{ fromService: 'orders', route: { system: 'platform', method: 'GET', path: '/health' }, servers: ['catalog', 'customers'] }]);
    expect(application.links.map((link) => link.routes.map(({ path }) => path))).toEqual([['/products/:sku']]);
  });

  it('never links a service to itself', () => {
    const application = httpLinksOf([service('orders', { served: served('GET /orders'), expected: [expected('orders-api', 'GET /orders')] })]);

    expect(application.links).toEqual([]);
    expect(application.outside.map(({ system }) => system)).toEqual(['orders-api']);
  });

  it('reads a link that carries only a generic route as suspect: a coincidence, not a dependency', () => {
    const links = httpLinksOf([
      service('orders', { served: [], expected: [expected('payments', 'GET /health'), expected('catalog', 'GET /health'), expected('catalog', 'GET /products/:sku')] }),
      service('payments', { served: served('GET /health'), expected: [] }),
      service('catalog', { served: served('GET /products/{sku}'), expected: [] }),
    ]).links;

    expect(links.map(({ toService, suspect }) => `${toService}:${suspect}`)).toEqual(['payments:true', 'catalog:false']);
  });

  it('tells a system served by several services, one entry point in front of them, without calling it an anomaly', () => {
    const application = httpLinksOf([
      service('front', { served: [], expected: [expected('entry', 'GET /orders'), expected('entry', 'GET /products')] }),
      service('orders', { served: served('GET /orders'), expected: [] }),
      service('catalog', { served: served('GET /products'), expected: [] }),
    ]);

    expect(application.spread).toEqual([{ fromService: 'front', system: 'entry', toServices: ['orders', 'catalog'] }]);
    expect(application.ambiguous).toEqual([]);
  });

  it("tells the routes of a link the called service's own tests never play, when its run tells what they play", () => {
    const called = (played: ServiceRoutes['played']) => [
      service('front', { served: [], expected: [expected('api', 'GET /alerts'), expected('api', 'GET /orders/:id')] }),
      service('api', { served: served('GET /alerts', 'GET /orders/{id}'), expected: [], ...(played === undefined ? {} : { played }) }),
    ];

    expect(httpLinksOf(called(served('GET /alerts'))).links[0]?.unplayed).toEqual([expected('api', 'GET /orders/:id')]);
    expect(httpLinksOf(called(served('GET /alerts', 'GET /orders/{id}'))).links[0]?.unplayed).toEqual([]);
    expect(httpLinksOf(called(undefined)).links[0]).not.toHaveProperty('unplayed');
  });

  it("never says unplayed a route the called service's last run could not measure, and says why", () => {
    const called = (routes: Pick<ServiceRoutes, 'played' | 'unmeasured'>) => [
      service('front', { served: [], expected: [expected('api', 'GET /alerts'), expected('api', 'GET /orders/:id')] }),
      service('api', { served: served('GET /alerts', 'GET /orders/{id}'), expected: [], ...routes }),
    ];

    expect(httpLinksOf(called({ unmeasured: { cause: 'unrecordedCalls' } })).links[0]).toMatchObject({
      unplayed: [],
      unmeasured: { routes: [expected('api', 'GET /alerts'), expected('api', 'GET /orders/:id')], why: { cause: 'unrecordedCalls' } },
    });
    expect(httpLinksOf(called({ played: served('GET /alerts'), unmeasured: { cause: 'partialRun', played: 1, total: 24 } })).links[0]).toMatchObject({
      unplayed: [],
      unmeasured: { routes: [expected('api', 'GET /orders/:id')], why: { cause: 'partialRun', played: 1, total: 24 } },
    });
    expect(httpLinksOf(called({ played: served('GET /alerts', 'GET /orders/{id}'), unmeasured: { cause: 'partialRun', played: 1, total: 24 } })).links[0]).not.toHaveProperty('unmeasured');
  });

  it('tells the routes a service plays for a service actor that no service of the application calls', () => {
    const forShipping = { method: 'GET', path: '/orders/{id}', scenarios: ['a.feature:3|read'] };
    const forBilling = { method: 'POST', path: '/orders/{id}/invoice', scenarios: ['a.feature:9|invoice'] };
    const application = httpLinksOf([
      service('storefront', { served: [], expected: [expected('orders', 'GET /orders/:id')] }),
      service('orders', { served: served('GET /orders/{id}', 'POST /orders/{id}/invoice'), expected: [], servedToServices: [forShipping, forBilling] }),
    ]);

    expect(application.uncalled).toEqual([{ toService: 'orders', routes: [forBilling] }]);
    expect(httpLinksOf([service('orders', { served: served('GET /orders/{id}'), expected: [] })]).uncalled).toEqual([]);
  });

  it('leaves a partner out of the routes no service calls: its callers live in its own application', () => {
    const application = httpLinksOf([
      { name: 'payments', partner: {}, http: { served: served('POST /refunds'), expected: [], servedToServices: [{ method: 'POST', path: '/refunds', scenarios: ['r.feature:2|refund'] }] } },
    ]);

    expect(application.uncalled).toEqual([]);
  });

  it('lists a route once, however many operations of a system declare it, their calls added up and their scenarios joined', () => {
    const links = httpLinksOf([
      service('notifications', {
        served: [],
        expected: [expected('mail', 'POST /mail', { count: 2, scenarios: ['a', 'b'] }), expected('mail', 'POST /mail', { count: 1, scenarios: ['b'] })],
      }),
    ]);

    expect(links.outside[0]?.routes).toEqual([{ system: 'mail', method: 'POST', path: '/mail', calls: { count: 3, scenarios: ['a', 'b'] } }]);
  });

  it('joins the requests recorded under each operation that declares a route', () => {
    const sent = (scenario: string) => ({ scenario, url: '/mail' });
    const links = httpLinksOf([
      service('notifications', {
        served: [],
        expected: [expected('mail', 'POST /mail', { count: 1, scenarios: ['a'], samples: [sent('a')] }), expected('mail', 'POST /mail', { count: 1, scenarios: ['b'], samples: [sent('b')] })],
      }),
    ]);

    expect(links.outside[0]?.routes[0]?.calls?.samples).toEqual([sent('a'), sent('b')]);
  });
});

describe('a route several services serve', () => {
  const relayed = (system: string) => [
    service('storefront', { served: [], expected: [expected(system, 'GET /orders/:id')] }),
    service('orders', { served: served('GET /orders/{id}'), expected: [] }),
    service('relay', { served: served('GET /orders/{id}'), expected: [] }),
  ];

  it('reaches the one its caller names as the system it expects it of, the other only relaying it', () => {
    const links = httpLinksOf(relayed('orders'));

    expect(links.links.map(({ fromService, toService }) => `${fromService} → ${toService}`)).toEqual(['storefront → orders']);
    expect(links.ambiguous).toEqual([]);
  });

  it('makes, of a caller\'s ambiguous routes, one call that may reach any service serving one of them', () => {
    const route = (path: string) => expected('shop', `GET ${path}`);
    const calls = ambiguousCallsOf([
      { fromService: 'storefront', route: route('/orders/:id'), servers: ['orders', 'relay'] },
      { fromService: 'storefront', route: route('/carts/:id'), servers: ['carts', 'relay'] },
      { fromService: 'admin', route: route('/orders/:id'), servers: ['orders', 'relay'] },
    ]);

    expect(calls).toEqual([
      { fromService: 'storefront', routes: [route('/orders/:id'), route('/carts/:id')], servers: ['orders', 'relay', 'carts'] },
      { fromService: 'admin', routes: [route('/orders/:id')], servers: ['orders', 'relay'] },
    ]);
  });

  it('lists the arrows of the map in the order it draws them, the ambiguous calls last', () => {
    expect(httpArrowsOf(httpLinksOf([...relayed('shop'), service('storefront-two', { served: [], expected: [expected('stock', 'GET /stock')] })])).map(({ fromService, routes }) => `${fromService} ${routes[0]!.path}`)).toEqual([
      'storefront-two /stock',
      'storefront /orders/:id',
    ]);
  });

  it('stays ambiguous when the name its caller expects it of is none of them', () => {
    expect(httpLinksOf(relayed('shop')).ambiguous.map(({ servers }) => servers)).toEqual([['orders', 'relay']]);
  });
});

describe('a generic route', () => {
  it('is a health, status or metrics endpoint, or the root', () => {
    expect(['/health', '/healthz', '/actuator/health', '/status', '/metrics', '/ping', '/', '/version'].filter(isGenericRoute)).toHaveLength(8);
  });

  it('is not a business route that happens to end like one', () => {
    expect(['/orders/:id/status', '/products/:sku', '/reservations'].filter(isGenericRoute)).toEqual([]);
  });
});

describe('the routes of a service, read from its frozen model', () => {
  const model = {
    http: { routes: served('GET /products/{sku}') },
    apis: [
      { system: 'inventory:reservations', backend: 'inventory', endpoints: [{ key: 'inventory:reservations:reserveStock', method: 'POST', path: '/reservations' }, { key: 'inventory:reservations:watch', kind: 'event' }] },
      { system: 'catalog', endpoints: [{ key: 'catalog:readProduct', method: 'GET', path: '/products/:sku' }] },
    ],
    execution: {
      byScenario: {
        'a.feature:3|first': {
          consumedQueries: [{ system: 'inventory:reservations:reserveStock', change: { kind: 'entries', count: 2 } }],
          observedEffects: [{ system: 'inventory:reservations:reserveStock', change: { kind: 'entries', count: 2 } }],
        },
        'a.feature:9|second': { consumedQueries: [{ system: 'inventory:reservations:reserveStock', change: { kind: 'entries', count: 1 } }] },
      },
    },
  };

  it('are also its use cases: the routes that trigger each, the operations of its systems it calls', () => {
    const routes = serviceRoutesOf({
      actions: [
        { name: 'Place an order', routes: served('POST /orders'), dependencies: [{ system: 'inventory:reservations', ops: ['inventory', 'inventory.reserveStock'] }, { system: 'db:orders', ops: ['ordersDb'] }] },
      ],
    });

    expect(routes?.useCases).toEqual([{ name: 'Place an order', routes: served('POST /orders'), calls: ['inventory:reservations:reserveStock'], emits: [], receives: [] }]);
  });

  it('are the routes it serves and those each of its systems declares, under the backend, else the system', () => {
    const routes = serviceRoutesOf(model);

    expect(routes?.served).toEqual(served('GET /products/{sku}'));
    expect(routes?.expected.map(({ system, method, path }) => `${system} ${method} ${path}`)).toEqual(['inventory POST /reservations', 'catalog GET /products/:sku']);
  });

  it('count the calls the run saw on each route, once per scenario however many lists tell it, with the scenarios that made them; none for a route never called', () => {
    expect(serviceRoutesOf(model)?.expected.map(({ calls }) => calls)).toEqual([
      { count: 3, scenarios: ['a.feature:3|first', 'a.feature:9|second'] },
      { count: 0, scenarios: [] },
    ]);
  });

  it('count a scenario once however many ways of doing played it, each of its calls counted', () => {
    const playedTwoWays = {
      ...model,
      execution: {
        byScenario: {
          'a.feature:3|first': { outboundCalls: [{ operation: 'inventory:reservations:reserveStock', count: 1 }] },
          'a.feature:3|first · via the Cart tab': { outboundCalls: [{ operation: 'inventory:reservations:reserveStock', count: 1 }] },
        },
      },
    };

    expect(serviceRoutesOf(playedTwoWays)?.expected[0]?.calls).toEqual({ count: 2, scenarios: ['a.feature:3|first'] });
  });

  it('count the calls a route received from the journal of the mocks, a call its base response served included (d20)', () => {
    const byJournal = {
      ...model,
      execution: {
        byScenario: {
          'a.feature:3|first': { outboundCalls: [{ operation: 'inventory:reservations:reserveStock', count: 3 }], consumedQueries: [{ system: 'inventory:reservations:reserveStock', change: { kind: 'entries', count: 2 } }] },
          'a.feature:9|second': { outboundCalls: [{ operation: 'catalog:readProduct', count: 1 }] },
        },
      },
    };

    expect(serviceRoutesOf(byJournal)?.expected.map(({ calls }) => calls)).toEqual([
      { count: 3, scenarios: ['a.feature:3|first'] },
      { count: 1, scenarios: ['a.feature:9|second'] },
    ]);
  });

  it('keep the requests the mocks recorded on a route, once per scenario however many lists tell them, to read what was sent and answered', () => {
    const request = JSON.stringify({ url: '/reservations', method: 'POST', body: '{"sku":"MUG-1"}', responseStatus: 201, responseBody: '{"id":"r-1"}' });
    const recorded = { system: 'inventory:reservations:reserveStock', change: { kind: 'entries', count: 1 }, samples: [request] };
    const routes = serviceRoutesOf({ apis: model.apis, execution: { byScenario: { 'a.feature:3|reserve a mug': { consumedQueries: [recorded], observedEffects: [recorded] } } } });

    expect(routes?.expected[0]?.calls?.samples).toEqual([{ scenario: 'reserve a mug', url: '/reservations', body: '{"sku":"MUG-1"}', status: 201, response: '{"id":"r-1"}' }]);
  });

  it('keep the text a request sent and got back as it went, from a run that records its bodies decoded', () => {
    const request = JSON.stringify({ url: '/reservations', method: 'POST', body: { sku: 'MUG-1' }, bodyText: '{"sku":"MUG-1"}', responseStatus: 201, responseBody: { id: 'r-1' }, responseBodyText: '{"id":"r-1"}' });
    const recorded = { system: 'inventory:reservations:reserveStock', change: { kind: 'entries', count: 1 }, samples: [request] };
    const routes = serviceRoutesOf({ apis: model.apis, execution: { byScenario: { 'a.feature:3|reserve a mug': { consumedQueries: [recorded] } } } });

    expect(routes?.expected[0]?.calls?.samples).toEqual([{ scenario: 'reserve a mug', url: '/reservations', body: '{"sku":"MUG-1"}', status: 201, response: '{"id":"r-1"}' }]);
  });

  it('keep five requests at most on a route, and none that the run did not record as a request', () => {
    const request = (sku: string) => JSON.stringify({ url: '/reservations', method: 'POST', body: sku });
    const samples = ['1', '2', '3', '4', '5', '6'].map(request).concat(['not json']);
    const routes = serviceRoutesOf({ apis: model.apis, execution: { byScenario: { 'a.feature:3|many': { consumedQueries: [{ system: 'inventory:reservations:reserveStock', change: { kind: 'entries', count: 6 }, samples }] } } } });

    expect(routes?.expected[0]?.calls?.samples?.map((sample) => sample.body)).toEqual(['1', '2', '3', '4', '5']);
    expect(serviceRoutesOf(model)?.expected[0]?.calls).not.toHaveProperty('samples');
  });

  it('count nothing without a run, and leave unknown what the service serves when an older model does not tell', () => {
    const routes = serviceRoutesOf({ apis: model.apis, execution: null, http: { total: 3 } });

    expect(routes?.served).toBeUndefined();
    expect(routes?.expected.every(({ calls }) => calls === undefined)).toBe(true);
    expect(serviceRoutesOf(undefined)).toBeUndefined();
  });

  it('play the served routes the requests of its passing scenarios reached, a failing one proving nothing', () => {
    const played = serviceRoutesOf({
      http: { routes: served('GET /alerts', 'GET /alerts/{id}', 'DELETE /alerts/{id}') },
      apis: [],
      execution: {
        byScenario: {
          'a.feature:3|read': { status: 'passed', sutCalls: [{ method: 'GET', path: '/alerts/a-1' }, { method: 'GET', path: '/alerts' }] },
          'a.feature:9|delete': { status: 'failed', sutCalls: [{ method: 'DELETE', path: '/alerts/a-1' }] },
        },
      },
    })?.played;

    expect(played).toEqual(served('GET /alerts/{id}', 'GET /alerts'));
    expect(serviceRoutesOf({ http: { routes: served('GET /alerts') }, apis: [] })).not.toHaveProperty('played');
  });

  it('play nothing when the run recorded no call to the application, its infra giving no address of it', () => {
    const routes = serviceRoutesOf({
      http: { routes: served('GET /alerts') },
      apis: [],
      scenarios: [{ key: 'a.feature:3|read' }],
      execution: { sutCallsUnrecorded: true, byScenario: { 'a.feature:3|read': { status: 'passed' } } },
    });

    expect(routes).not.toHaveProperty('played');
    expect(routes?.unmeasured).toEqual({ cause: 'unrecordedCalls' });
  });

  it('tell a run that played part of the suite, what that part played kept', () => {
    const routes = serviceRoutesOf({
      http: { routes: served('GET /alerts', 'DELETE /alerts/{id}') },
      apis: [],
      scenarios: [{ key: 'a.feature:3|read' }, { key: 'a.feature:9|delete' }],
      execution: { suitePlayed: 'part', byScenario: { 'a.feature:3|read': { status: 'passed', sutCalls: [{ method: 'GET', path: '/alerts' }] } } },
    });

    expect(routes?.played).toEqual(served('GET /alerts'));
    expect(routes?.unmeasured).toEqual({ cause: 'partialRun', played: 1, total: 2 });
  });

  it('do not tell partial a run that says it played the whole suite, though the analysis knows a scenario it never plays', () => {
    const routes = serviceRoutesOf({
      http: { routes: served('GET /alerts', 'DELETE /alerts/{id}') },
      apis: [],
      scenarios: [{ key: 'a.feature:3|read' }, { key: 'a.feature:9|delete' }],
      execution: { suitePlayed: 'whole', byScenario: { 'a.feature:3|read': { status: 'passed', sutCalls: [{ method: 'GET', path: '/alerts' }] } } },
    });

    expect(routes).not.toHaveProperty('unmeasured');
  });

  it('read an older model as before: a full run without the field measured its calls', () => {
    const routes = serviceRoutesOf({
      http: { routes: served('GET /alerts') },
      apis: [],
      scenarios: [{ key: 'a.feature:3|read' }],
      execution: { byScenario: { 'a.feature:3|read': { status: 'passed' } } },
    });

    expect(routes?.played).toEqual([]);
    expect(routes).not.toHaveProperty('unmeasured');
  });

  it('tell no measure missing for a service that serves no route', () => {
    const routes = serviceRoutesOf({ http: { routes: [] }, apis: [], execution: { sutCallsUnrecorded: true, byScenario: {} } });

    expect(routes).not.toHaveProperty('unmeasured');
  });

  it('tell the served routes a passing scenario played with a service as its actor, and which scenarios', () => {
    const routes = serviceRoutesOf({
      http: { routes: served('GET /orders/{id}', 'POST /orders', 'DELETE /orders/{id}') },
      apis: [],
      actorKinds: { 'shipping service': 'service', customer: 'human' },
      scenarios: [
        { key: 'a.feature:3|read', actors: ['shipping service'] },
        { key: 'a.feature:9|place', actors: ['customer'] },
        { key: 'a.feature:15|cancel', actors: ['shipping service'] },
        { key: 'a.feature:21|read again', actors: ['shipping service'] },
      ],
      execution: {
        byScenario: {
          'a.feature:3|read': { status: 'passed', sutCalls: [{ method: 'GET', path: '/orders/o-1' }] },
          'a.feature:9|place': { status: 'passed', sutCalls: [{ method: 'POST', path: '/orders' }] },
          'a.feature:15|cancel': { status: 'failed', sutCalls: [{ method: 'DELETE', path: '/orders/o-1' }] },
          'a.feature:21|read again': { status: 'passed', sutCalls: [{ method: 'GET', path: '/orders/o-2' }] },
        },
      },
    });

    expect(routes?.servedToServices).toEqual([{ method: 'GET', path: '/orders/{id}', scenarios: ['a.feature:3|read', 'a.feature:21|read again'] }]);
    expect(serviceRoutesOf({ http: { routes: served('GET /orders') }, apis: [] })).not.toHaveProperty('servedToServices');
  });

  it('take the API the project declares when the model lacks it, the model telling its own first', () => {
    expect(serviceRoutesOf({ http: null, apis: [] }, served('GET /alerts'))?.served).toEqual(served('GET /alerts'));
    expect(serviceRoutesOf({ http: { routes: served('GET /products') }, apis: [] }, served('GET /alerts'))?.served).toEqual(served('GET /products'));
  });

  it('are none served for a front: its pages listed, no routes published', () => {
    expect(serviceRoutesOf({ http: null, pages: [{ name: 'home' }], apis: [] })?.served).toEqual([]);
    expect(serviceRoutesOf({ http: null, pages: [{ name: 'home' }], apis: [] })?.front).toBe(true);
    expect(serviceRoutesOf({ http: null, pages: [], apis: [] })?.served).toBeUndefined();
  });
});

describe('the flow a call starts, service after service', () => {
  const calling = (system: string, written: string, operation: string): ExpectedRoute => ({ ...expected(system, written), operations: [operation] });
  const useCase = (name: string, route: string, calls: string[]) => ({ name, routes: served(route), calls });
  const shop = [
    service('storefront', { served: [], expected: [calling('orders', 'POST /orders', 'orders:place'), calling('orders', 'GET /orders', 'orders:list')] }),
    service('orders', {
      served: served('POST /orders', 'GET /orders'),
      expected: [calling('catalog', 'GET /products/:sku', 'catalog:read'), calling('inventory', 'POST /reservations', 'inventory:reserve'), calling('payments', 'POST /refunds', 'payments:refund')],
      useCases: [useCase('Place an order', 'POST /orders', ['catalog:read', 'inventory:reserve']), useCase('List my orders', 'GET /orders', []), useCase('Refund', 'POST /refunds-request', ['payments:refund'])],
    }),
    service('catalog', { served: served('GET /products/{sku}'), expected: [] }),
    service('inventory', { served: served('POST /reservations'), expected: [], useCases: [useCase('Reserve stock', 'POST /reservations', [])] }),
  ];
  const flowOf = (arrow: number) =>
    httpLinksOf(shop).flows[arrow]!.filter((hop): hop is CallHop => 'arrow' in hop).map(({ arrow: at, route, useCases, depth }) => `${depth} ${at} ${route.method} ${route.path}${useCases.length === 0 ? '' : ` « ${useCases.join(', ')} »`}`);

  it('follows the use case the call reaches to the calls it declares, and on, each step under the one that leads to it', () => {
    expect(flowOf(0)).toEqual(['0 0 POST /orders « Place an order »', '1 1 GET /products/:sku', '1 2 POST /reservations « Reserve stock »', '0 0 GET /orders « List my orders »']);
  });

  it('follows a service seen twice, under one name, by the use cases of both: an older model of it hides nothing', () => {
    const twice = [...shop, service('orders', { expected: [] })];

    expect(httpLinksOf(twice).flows[0]![0]).toMatchObject({ useCases: ['Place an order'] });
  });

  it('leaves out what the called service calls for another use case', () => {
    expect(flowOf(0).some((hop) => hop.includes('/refunds'))).toBe(false);
  });

  it('starts a flow at an arrow deeper in, and stops at an external API', () => {
    expect(flowOf(2)).toEqual(['0 2 POST /reservations « Reserve stock »']);
    expect(flowOf(3)).toEqual(['0 3 POST /refunds']);
  });
});

describe('the events of a use case, measured by the scenarios that play it', () => {
  it('emits what the scenarios playing it emitted, and receives what they were fed', () => {
    const routes = serviceRoutesOf({
      http: { routes: served('POST /orders') },
      apis: [],
      actions: [{ name: 'Place an order', routes: served('POST /orders') }, { name: 'Show the order confirmed' }],
      scenarios: [
        { actions: ['Place an order'], emittedEvents: ['OrderPlaced'], events: [] },
        { actions: ['Place an order'], emittedEvents: ['OrderPlaced', 'StockReserved'], events: [] },
        { actions: ['Show the order confirmed'], emittedEvents: [], events: ['OrderPlaced'] },
        { actions: ['Cancel an order'], emittedEvents: ['OrderCancelled'], events: [] },
      ],
    });

    expect(routes?.useCases?.map(({ name, emits, receives }) => ({ name, emits, receives }))).toEqual([
      { name: 'Place an order', emits: ['OrderPlaced', 'StockReserved'], receives: [] },
      { name: 'Show the order confirmed', emits: [], receives: ['OrderPlaced'] },
    ]);
  });

  it('knows no event of a use case when the model tells none by scenario', () => {
    const routes = serviceRoutesOf({ http: { routes: served('POST /orders') }, apis: [], actions: [{ name: 'Place an order', routes: served('POST /orders') }] });

    expect(routes?.useCases?.[0]).toMatchObject({ emits: [], receives: [] });
  });
});

describe('a flow follows the events of the use cases it reaches', () => {
  const calling = (system: string, written: string, operation: string): ExpectedRoute => ({ ...expected(system, written), operations: [operation] });
  const useCase = (name: string, routes: string[], calls: string[], events: { emits?: string[]; receives?: string[] } = {}) => ({
    name,
    routes: served(...routes),
    calls,
    emits: events.emits ?? [],
    receives: events.receives ?? [],
  });
  const edge = (eventId: string, fromService: string, toService: string) => ({ eventId, fromService, toService, toScenarios: 1 });
  const shop = [
    service('storefront', {
      served: [],
      expected: [calling('orders', 'POST /orders', 'orders:place'), calling('orders', 'GET /orders', 'orders:list')],
      useCases: [useCase('Show the order confirmed', [], ['orders:list'], { receives: ['OrderPlaced'] }), useCase('Show the receipt sent', [], [], { receives: ['ReceiptMailed'] })],
    }),
    service('orders', {
      served: served('POST /orders', 'GET /orders'),
      expected: [],
      useCases: [useCase('Place an order', ['POST /orders'], [], { emits: ['OrderPlaced'] }), useCase('List my orders', ['GET /orders'], [])],
    }),
    service('notifications', { served: [], expected: [], useCases: [useCase('Mail the receipt', [], [], { receives: ['OrderPlaced'], emits: ['ReceiptMailed'] })] }),
  ];
  const edges = [edge('OrderPlaced', 'orders', 'storefront'), edge('OrderPlaced', 'orders', 'notifications'), edge('ReceiptMailed', 'notifications', 'storefront'), edge('OrderPlaced', 'orders', 'shipping')];
  const flowOf = (arrow: number) =>
    httpLinksOf(shop, edges).flows[arrow]!.map((hop) => {
      const said = 'eventId' in hop ? `${hop.fromService} → ${hop.toService} ${hop.eventId}` : `${hop.arrow} ${hop.route.method} ${hop.route.path}`;
      return `${hop.depth} ${said}${hop.useCases.length === 0 ? '' : ` « ${hop.useCases.join(', ')} »`}`;
    });

  it('follows an event the reached use case emits to the use cases of each service that receives it, and on', () => {
    expect(flowOf(0)).toEqual([
      '0 0 POST /orders « Place an order »',
      '1 orders → storefront OrderPlaced « Show the order confirmed »',
      '2 0 GET /orders « List my orders »',
      '1 orders → notifications OrderPlaced « Mail the receipt »',
      '2 notifications → storefront ReceiptMailed « Show the receipt sent »',
      '1 orders → shipping OrderPlaced',
    ]);
  });

  it('takes a step once: a flow that comes back where it went stops there', () => {
    const looping = shop.map((one) =>
      one.name === 'storefront' ? service('storefront', { ...one.http, useCases: [useCase('Show the order confirmed', [], ['orders:place'], { receives: ['OrderPlaced'] })] }) : one,
    );
    const flow = httpLinksOf(looping, edges.slice(0, 1)).flows[0]!;

    expect(flow.map((hop) => ('eventId' in hop ? `${hop.depth} ${hop.eventId}` : `${hop.depth} ${hop.route.method} ${hop.route.path}`))).toEqual(['0 POST /orders', '1 OrderPlaced', '0 GET /orders']);
  });

  const translate = (hop: FlowHop) =>
    `${'eventId' in hop ? `${hop.fromService} → ${hop.toService} ${hop.eventId}` : `${hop.arrow} ${hop.route.method} ${hop.route.path}`}${hop.useCases.length === 0 ? '' : ` « ${hop.useCases.join(', ')} »`}`;
  const causesOf = (links: typeof edges, at: number, services = shop) => httpLinksOf(services, links).causes![at]!.map((path) => path.map(translate));

  it('traces what leads to an event arrow back to the call that started it, from the origin to the arrow', () => {
    expect(causesOf(edges, 2)).toEqual([
      [
        '0 POST /orders « Place an order »',
        'orders → notifications OrderPlaced « Mail the receipt »',
        'notifications → storefront ReceiptMailed « Show the receipt sent »',
      ],
    ]);
    expect(causesOf(edges, 3)).toEqual([['0 POST /orders « Place an order »', 'orders → shipping OrderPlaced']]);
  });

  it('traces each branch to its origin, two branches sharing their first steps both reaching it', () => {
    const delivery = [
      service('storefront', { served: [], expected: [calling('orders', 'POST /orders', 'orders:place')], useCases: [useCase('Show the delivery date', [], [], { receives: ['DeliveryPlanned'] })] }),
      service('orders', { served: served('POST /orders'), expected: [], useCases: [useCase('Place an order', ['POST /orders'], [], { emits: ['OrderPlaced'] })] }),
      service('inventory', { served: [], expected: [], useCases: [useCase('Reserve stock', [], [], { receives: ['OrderPlaced'], emits: ['StockReserved', 'StockShort'] })] }),
      service('shipping', {
        served: [],
        expected: [],
        useCases: [
          useCase('Plan the delivery', [], [], { receives: ['StockReserved'], emits: ['DeliveryPlanned'] }),
          useCase('Delay the delivery', [], [], { receives: ['StockShort'], emits: ['DeliveryPlanned'] }),
        ],
      }),
    ];
    const links = [
      edge('OrderPlaced', 'orders', 'inventory'),
      edge('StockReserved', 'inventory', 'shipping'),
      edge('StockShort', 'inventory', 'shipping'),
      edge('DeliveryPlanned', 'shipping', 'storefront'),
    ];

    expect(causesOf(links, 3, delivery)).toEqual([
      [
        '0 POST /orders « Place an order »',
        'orders → inventory OrderPlaced « Reserve stock »',
        'inventory → shipping StockReserved « Plan the delivery »',
        'shipping → storefront DeliveryPlanned « Show the delivery date »',
      ],
      [
        '0 POST /orders « Place an order »',
        'orders → inventory OrderPlaced « Reserve stock »',
        'inventory → shipping StockShort « Delay the delivery »',
        'shipping → storefront DeliveryPlanned « Show the delivery date »',
      ],
    ]);
  });

  it('numbers each step of a path by its place in it', () => {
    expect(httpLinksOf(shop, edges).causes![2]![0]!.map((hop) => hop.depth)).toEqual([0, 1, 2]);
  });

  it('leaves an event arrow nothing leads to alone on its path', () => {
    const quiet = shop.map((one) => (one.name === 'orders' ? service('orders', { ...one.http, useCases: [] }) : one));

    expect(causesOf(edges, 0, quiet)).toEqual([['orders → storefront OrderPlaced « Show the order confirmed »']]);
  });

  it('takes no step twice going back: a chain that loops stops where it closes', () => {
    const looping = shop.map((one) =>
      one.name === 'storefront' ? service('storefront', { ...one.http, useCases: [useCase('Show the order confirmed', [], ['orders:place'], { receives: ['OrderPlaced'] })] }) : one,
    );

    expect(causesOf(edges.slice(0, 1), 0, looping)).toEqual([['0 POST /orders « Place an order »', 'orders → storefront OrderPlaced « Show the order confirmed »']]);
  });

  it('follows no event without the event arrows of the map', () => {
    expect(httpLinksOf(shop).flows[0]!.every((hop) => !('eventId' in hop))).toBe(true);
  });
});
