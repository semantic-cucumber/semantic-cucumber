import { describe, expect, it } from 'vitest';
import type { ApplicationExchanges } from '../../../../src/model/judgements/application/application-exchanges';
import type { ExpectedRoute } from '../../../../src/model/judgements/application/http-links';
import { calledRoutesFirst, callProofOf, isNeverCalled, linkKindsOf, mapFlagsOf, routeVerdictOf } from '../../../../src/model/judgements/application/map-judgements';

const route = (system: string, written: string, calls?: ExpectedRoute['calls']): ExpectedRoute => ({
  system,
  method: written.split(' ')[0]!,
  path: written.split(' ')[1]!,
  ...(calls === undefined ? {} : { calls }),
});
const reserve = route('inventory', 'POST /reservations');
const release = route('inventory', 'POST /releases');
const partial = { cause: 'partialRun' as const, played: 3, total: 10 };

describe('the verdict of a route of an HTTP arrow', () => {
  it('says not measured before anything else, and nothing where the run does not tell', () => {
    expect([
      routeVerdictOf(reserve, { unmeasured: { routes: [reserve], why: partial }, unplayed: [reserve] }),
      routeVerdictOf(reserve, { unmeasured: { routes: [release], why: partial } }),
      routeVerdictOf(reserve, {}),
    ]).toEqual(['unmeasured', undefined, undefined]);
  });

  it('knows a route by its method and its path, whatever system names it', () => {
    expect([
      routeVerdictOf(reserve, { unplayed: [route('stock', 'POST /reservations')] }),
      routeVerdictOf(reserve, { unplayed: [route('inventory', 'GET /reservations')] }),
      routeVerdictOf(reserve, { unplayed: [] }),
      routeVerdictOf(reserve, { unmeasured: { routes: [release], why: { cause: 'unrecordedCalls' } }, unplayed: [release] }),
    ]).toEqual(['unplayed', 'played', 'played', 'played']);
  });
});

describe('a route never called', () => {
  it('is one the run counted no call of', () => {
    expect([
      isNeverCalled(reserve),
      isNeverCalled(route('inventory', 'POST /reservations', { count: 0, scenarios: [] })),
      isNeverCalled(route('inventory', 'POST /reservations', { count: 3, scenarios: ['a.feature:2|a'] })),
    ]).toEqual([false, true, false]);
  });
});

describe('the routes of an arrow as its label names them', () => {
  it('keeps their order, those the run never called after the others', () => {
    const released = route('inventory', 'POST /releases', { count: 0, scenarios: [] });
    const read = route('inventory', 'GET /stock', { count: 0, scenarios: [] });
    const reserved = route('inventory', 'POST /reservations', { count: 2, scenarios: ['a.feature:2|a'] });

    expect(calledRoutesFirst([released, reserve, read, reserved]).map((each) => each.path)).toEqual(['/reservations', '/reservations', '/releases', '/stock']);
  });
});

describe('how far an HTTP arrow to a service is proven', () => {
  it('rates it by what the called service runs of its routes', () => {
    expect([
      callProofOf({ unmeasured: { routes: [reserve], why: partial }, unplayed: [release] }),
      callProofOf({}),
      callProofOf({ unplayed: [] }),
      callProofOf({ unplayed: [release] }),
    ]).toEqual([
      { level: 'unmeasured', unmeasured: { routes: [reserve], why: partial } },
      { level: 'route', by: 'declared' },
      { level: 'route', by: 'played' },
      { level: 'unplayed', unplayed: [release] },
    ]);
  });
});

const service = (name: string) => ({ name, measured: true, emits: 0, receives: 0 });
const application: ApplicationExchanges = {
  services: ['storefront', 'orders', 'catalog', 'inventory', 'notifications', 'shipping', 'customers', 'quiet'].map(service),
  edges: [{ eventId: 'OrderConfirmed', fromService: 'orders', toService: 'notifications', toScenarios: 1 }],
  loose: [{ eventId: 'OrderArchived', fromService: 'shipping' }],
  incoming: [
    { toService: 'storefront', producer: 'pricing', eventIds: ['PriceChanged'] },
    { toService: 'inventory', eventIds: ['StockCounted'] },
  ],
  http: {
    links: [{ fromService: 'storefront', toService: 'orders', routes: [route('orders', 'POST /orders')], suspect: false }],
    outside: [{ fromService: 'shipping', system: 'carrier', routes: [route('carrier', 'POST /labels')], sure: true }],
    ambiguous: [{ fromService: 'customers', route: route('platform', 'GET /status'), servers: ['catalog', 'inventory'] }],
    spread: [],
    flows: [],
    uncalled: [{ toService: 'catalog', routes: [{ method: 'POST', path: '/imports', scenarios: ['imports.feature:3|imports'] }] }],
  },
};

describe('the kinds of link of each service', () => {
  it('gives each service the natures of the links it has an end of, and none to a service without any', () => {
    const kinds = linkKindsOf(application);

    expect(Object.fromEntries([...kinds].map(([name, natures]) => [name, [...natures].sort()]))).toEqual({
      storefront: ['event', 'http'],
      orders: ['event', 'http'],
      catalog: ['http'],
      inventory: ['event'],
      notifications: ['event'],
      shipping: ['event', 'http'],
      customers: ['http'],
      pricing: ['event'],
    });
  });
});

describe('the flags of the map', () => {
  it('keeps the routes several services serve, and the external APIs named like a service, scoped or not', () => {
    const named: ApplicationExchanges = {
      services: ['@shop/orders', 'catalog'].map(service),
      edges: [],
      loose: [],
      http: {
        links: [],
        outside: [
          { fromService: 'catalog', system: 'orders', routes: [route('orders', 'GET /orders')], sure: true },
          { fromService: 'catalog', system: '@shop/orders', routes: [route('@shop/orders', 'GET /orders/:id')], sure: false },
          { fromService: 'catalog', system: 'carrier', routes: [route('carrier', 'POST /labels')], sure: true },
          { fromService: '@shop/orders', system: 'catalog', routes: [route('catalog', 'GET /products')], sure: true },
        ],
        ambiguous: [{ fromService: 'catalog', route: route('platform', 'GET /status'), servers: ['@shop/orders', 'billing'] }],
        spread: [],
        flows: [],
      },
    };

    expect([mapFlagsOf(named), mapFlagsOf({ services: [service('quiet')], edges: [], loose: [] })]).toEqual([
      { ambiguous: named.http!.ambiguous, unlinked: [named.http!.outside[0], named.http!.outside[1], named.http!.outside[3]] },
      { ambiguous: [], unlinked: [] },
    ]);
  });
});
