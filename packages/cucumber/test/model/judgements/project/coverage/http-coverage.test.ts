import { describe, expect, it } from 'vitest';
import type { HttpRoute } from '../../../../../src/analysis/declarations/actions';
import {
  buildDomainCoverage,
  buildHttpCoverage,
  readOpenApiRoutes,
  readTsoaRoutes,
  routeOfCall,
} from '../../../../../src/model/judgements/project/coverage/http-coverage';

describe('readTsoaRoutes', () => {
  it('reads the app.method(path) calls of the generated routes.ts', () => {
    const source = `
      app.get('/v1/restocks', ...);
      app.post('/v1/restock/:orderId', ...);
      app.delete('/v1/restock/:orderId', ...);
    `;

    expect(readTsoaRoutes(source)).toEqual([
      { method: 'GET', path: '/v1/restocks' },
      { method: 'POST', path: '/v1/restock/:orderId' },
      { method: 'DELETE', path: '/v1/restock/:orderId' },
    ]);
  });
});

describe('readOpenApiRoutes', () => {
  it('prefixes with servers[].url in OpenAPI 3', () => {
    const spec = { servers: [{ url: '/v1' }], paths: { '/orders': { get: {}, post: {} } } };

    expect(readOpenApiRoutes(spec)).toEqual([
      { method: 'GET', path: '/v1/orders' },
      { method: 'POST', path: '/v1/orders' },
    ]);
  });

  it.each([
    ['an absolute URL', { url: 'https://api.example.com/v1' }, '/v1/orders'],
    ['an absolute URL with a port and a trailing slash', { url: 'http://localhost:3000/v1/' }, '/v1/orders'],
    ['an absolute URL without a path', { url: 'https://api.example.com' }, '/orders'],
    ['a URL without its scheme', { url: '//api.example.com/v1' }, '/v1/orders'],
    ['a path relative to the document', { url: './v1' }, '/v1/orders'],
    ['the root', { url: '/' }, '/orders'],
    ['variables', { url: 'https://{host}/{version}', variables: { host: { default: 'api.example.com' }, version: { default: 'v2' } } }, '/v2/orders'],
    ['a variable whose default YAML reads as a number', { url: 'https://api.example.com/v{version}', variables: { version: { default: 2 } } }, '/v2/orders'],
    ['a variable without a default', { url: 'https://api.example.com/{tenant}' }, '/{tenant}/orders'],
  ])('keeps only the path of a server given as %s', (_, server, path) => {
    expect(readOpenApiRoutes({ servers: [server], paths: { '/orders': { get: {} } } })).toEqual([{ method: 'GET', path }]);
  });

  it.each([
    ['./v1', '/docs/v1/orders'],
    ['v1', '/docs/v1/orders'],
    ['../v1', '/v1/orders'],
    ['/v1', '/v1/orders'],
    ['https://eu.example.com/v1', '/v1/orders'],
    ['https://eu.example.com', '/orders'],
  ])('reads the server %s from where the document was served', (server, path) => {
    const spec = { servers: [{ url: server }], paths: { '/orders': { get: {} } } };

    expect(readOpenApiRoutes(spec, 'https://api.example.com/docs/openapi.json')).toEqual([{ method: 'GET', path }]);
  });

  it('keeps an empty segment inside the path of a server, which the application serves as written', () => {
    const spec = { servers: [{ url: 'https://api.example.com/api//v1/' }], paths: { '/orders': { get: {} } } };

    expect(readOpenApiRoutes(spec)).toEqual([{ method: 'GET', path: '/api//v1/orders' }]);
  });

  it('goes up the parent segments of a server', () => {
    const spec = { servers: [{ url: 'https://api.example.com/v1/../v2/./' }], paths: { '/orders': { get: {} } } };

    expect(readOpenApiRoutes(spec)).toEqual([{ method: 'GET', path: '/v2/orders' }]);
  });

  it("prefers an operation's server to its path's, and its path's to the document's", () => {
    const spec = {
      servers: [{ url: 'https://api.example.com/v1' }],
      paths: {
        '/orders': { get: {} },
        '/refunds': { servers: [{ url: 'https://api.example.com/v2' }], get: {}, post: { servers: [{ url: 'https://pay.example.com' }] } },
      },
    };

    expect(readOpenApiRoutes(spec).map((read) => `${read.method} ${read.path}`)).toEqual(['GET /v1/orders', 'GET /v2/refunds', 'POST /refunds']);
  });

  it('joins a call to the route of an absolute server', () => {
    const routes = readOpenApiRoutes({ servers: [{ url: 'https://api.example.com/v1' }], paths: { '/orders/{id}': { get: {} } } });

    expect(routeOfCall({ method: 'GET', path: '/v1/orders/o-1' }, routes)?.path).toBe('/v1/orders/{id}');
  });

  it('follows a path written as a reference, with what is written beside it', () => {
    const spec = {
      paths: {
        '/orders': { $ref: '#/components/pathItems/Orders' },
        '/v2/orders': { $ref: '#/paths/~1orders', delete: {} },
        '/loop': { $ref: '#/paths/~1loop' },
        '/nowhere': { $ref: '#/components/pathItems/Gone' },
        '/elsewhere': { $ref: './elsewhere.yaml' },
      },
      components: { pathItems: { Orders: { get: { tags: ['order'] }, post: {} } } },
    };

    expect(readOpenApiRoutes(spec)).toEqual([
      { method: 'GET', path: '/orders', tag: 'order' },
      { method: 'POST', path: '/orders' },
      { method: 'GET', path: '/v2/orders', tag: 'order' },
      { method: 'POST', path: '/v2/orders' },
      { method: 'DELETE', path: '/v2/orders' },
    ]);
  });

  it('keeps what is written beside a reference that leads nowhere, or back to itself', () => {
    const spec = { paths: { '/orders': { $ref: './gone.yaml', delete: {} }, '/refunds': { $ref: '#/paths/~1refunds', post: {} } } };

    expect(readOpenApiRoutes(spec)).toEqual([
      { method: 'DELETE', path: '/orders' },
      { method: 'POST', path: '/refunds' },
    ]);
  });

  it('prefers what is written beside a reference to what it leads to', () => {
    const spec = {
      paths: { '/orders': { $ref: '#/components/pathItems/Orders', get: { tags: ['beside'] } } },
      components: { pathItems: { Orders: { get: { tags: ['referenced'] } } } },
    };

    expect(readOpenApiRoutes(spec)).toEqual([{ method: 'GET', path: '/orders', tag: 'beside' }]);
  });

  it('follows the reference that stands for all the paths', () => {
    const spec = { paths: { $ref: '#/components/x-paths' }, components: { 'x-paths': { '/orders': { get: {} } } } };

    expect(readOpenApiRoutes(spec)).toEqual([{ method: 'GET', path: '/orders' }]);
  });

  it.each([
    ['#/paths/~1orders~1%7Bid%7D', '/orders/{id}'],
    ['#/paths/~1~0drafts', '/~drafts'],
  ])('reads the escaped characters of a reference: %s', (reference, path) => {
    const spec = { paths: { [path]: { get: {} }, '/copy': { $ref: reference } } };

    expect(readOpenApiRoutes(spec)).toContainEqual({ method: 'GET', path: '/copy' });
  });

  it('prefixes with basePath in Swagger 2', () => {
    const spec = { basePath: '/v1', paths: { '/orders': { get: {} } } };

    expect(readOpenApiRoutes(spec)).toEqual([{ method: 'GET', path: '/v1/orders' }]);
  });

  it('takes the first tag as the domain of the route, omits it without a tag', () => {
    const spec = { servers: [{ url: '/v1' }], paths: { '/orders': { get: { tags: ['order'] }, post: {} } } };

    expect(readOpenApiRoutes(spec)).toEqual([
      { method: 'GET', path: '/v1/orders', tag: 'order' },
      { method: 'POST', path: '/v1/orders' },
    ]);
  });
});

function route(method: string, path: string): HttpRoute {
  return { method, path };
}

describe('buildHttpCoverage', () => {
  it('counts covered / untested and the percentage', () => {
    const routes = [route('GET', '/v1/a'), route('POST', '/v1/a'), route('GET', '/v1/b')];
    const actions = [route('GET', '/v1/a')];

    const cov = buildHttpCoverage(routes, actions);

    expect(cov).toMatchObject({ total: 3, covered: 1, percent: 33.3 });
    expect(cov.untested.map((r) => `${r.method} ${r.path}`)).toEqual(['POST /v1/a', 'GET /v1/b']);
  });

  it('counts once a route two use cases share', () => {
    const routes = [route('PATCH', '/orders/:id'), route('GET', '/orders')];
    const useCases = [route('PATCH', '/orders/:id'), route('PATCH', '/orders/:id')];

    expect(buildHttpCoverage(routes, useCases)).toMatchObject({ total: 2, covered: 1, percent: 50, orphans: [] });
  });

  it('matches a concrete path against a route with a parameter', () => {
    const cov = buildHttpCoverage([route('GET', '/v1/orders/:id')], [route('GET', '/v1/orders/123')]);

    expect(cov.covered).toBe(1);
  });

  // `/labels/:trackingNumber` covered `/:orderId/tracking` and `/:orderId/invoice` too.
  it('does not let a parameter of the action stand for a literal of the route', () => {
    const routes = [
      route('GET', '/v1/shipments/labels/:trackingNumber'),
      route('GET', '/v1/shipments/:orderId/tracking'),
      route('GET', '/v1/shipments/:orderId/invoice'),
    ];

    const cov = buildHttpCoverage(routes, [route('GET', '/v1/shipments/labels/:trackingNumber')]);

    expect(cov.covered).toBe(1);
    expect(cov.untested.map((r) => r.path)).toEqual(['/v1/shipments/:orderId/tracking', '/v1/shipments/:orderId/invoice']);
  });

  it('matches a parameter with a parameter whatever its name', () => {
    expect(buildHttpCoverage([route('GET', '/v1/order/:orderId')], [route('GET', '/v1/order/{id}')]).covered).toBe(1);
  });

  it('credits a literal action only to the most literal route it fits', () => {
    const cov = buildHttpCoverage([route('GET', '/v1/order/count'), route('GET', '/v1/order/:id')], [route('GET', '/v1/order/count')]);

    expect(cov.untested).toEqual([route('GET', '/v1/order/:id')]);
  });

  it('leaves the filtered routes out of the denominator', () => {
    const routes = [route('GET', '/v1/a'), route('POST', '/v1/carrier-webhooks/x'), route('GET', '/v1/metrics/sales')];
    const cov = buildHttpCoverage(routes, [], ['/v1/carrier-webhooks/*', '/v1/metrics/*']);

    expect(cov).toMatchObject({ total: 1, excluded: 2 });
  });

  it('keeps every route the app serves, the filtered ones included: another service may call them', () => {
    const routes = [route('GET', '/v1/a'), route('POST', '/v1/carrier-webhooks/x'), route('GET', '/v1/a')];

    expect(buildHttpCoverage(routes, [], ['/v1/carrier-webhooks/*']).routes).toEqual([route('GET', '/v1/a'), route('POST', '/v1/carrier-webhooks/x')]);
  });

  it('reports an orphan action when its route does not exist in the app', () => {
    const cov = buildHttpCoverage([route('GET', '/v1/a')], [route('GET', '/v1/disparue')]);

    expect(cov.orphans).toEqual([route('GET', '/v1/disparue')]);
  });

  it('does not make orphan an action aiming at an excluded route', () => {
    const cov = buildHttpCoverage([route('POST', '/v1/carrier-webhooks/x')], [route('POST', '/v1/carrier-webhooks/x')], ['/v1/carrier-webhooks/*']);

    expect(cov.orphans).toEqual([]);
  });

  it('reports the number of actions without a declared route', () => {
    expect(buildHttpCoverage([route('GET', '/v1/a')], [route('GET', '/v1/a')], [], 7).actionsWithoutRoute).toBe(7);
  });
});

function tagged(method: string, path: string, tag?: string): HttpRoute {
  return tag === undefined ? { method, path } : { method, path, tag };
}

// A route no action attaches may still be called by a When of a scenario not migrated yet.
describe('buildHttpCoverage — the calls of the run', () => {
  const routes = [route('GET', '/v1/order/:id'), route('GET', '/v1/checkout'), route('DELETE', '/v1/order/:id'), route('GET', '/v1/a')];
  const actions = [route('GET', '/v1/a')];

  it('tells the routes a When called from those nothing called, among those no action attaches', () => {
    const cov = buildHttpCoverage(routes, actions, [], 0, [
      { method: 'GET', path: '/v1/checkout' },
      { method: 'GET', path: '/v1/order/s1' },
    ]);

    expect(cov.calls?.called.map((r) => `${r.method} ${r.path}`)).toEqual(['GET /v1/order/:id', 'GET /v1/checkout']);
    expect(cov.calls?.neverCalled.map((r) => `${r.method} ${r.path}`)).toEqual(['DELETE /v1/order/:id']);
  });

  it('measures nothing without a call seen, rather than calling every route never called', () => {
    expect(buildHttpCoverage(routes, actions).calls).toBeUndefined();
  });

  it('leaves the attached routes and their count as they are', () => {
    const cov = buildHttpCoverage(routes, actions, [], 0, [{ method: 'GET', path: '/v1/checkout' }]);

    expect(cov).toMatchObject({ total: 4, covered: 1 });
    expect(cov.untested).toHaveLength(3);
  });
});

describe('routeOfCall', () => {
  it('gives the route with the most literal segments among those a call fits', () => {
    const inventory = [route('GET', '/v1/order/:id'), route('GET', '/v1/order/count')];

    expect(routeOfCall({ method: 'GET', path: '/v1/order/count' }, inventory)).toEqual(route('GET', '/v1/order/count'));
    expect(routeOfCall({ method: 'GET', path: '/v1/order/s1' }, inventory)).toEqual(route('GET', '/v1/order/:id'));
  });

  it('gives nothing for a call no route fits, nor for another method', () => {
    expect(routeOfCall({ method: 'POST', path: '/v1/order/s1' }, [route('GET', '/v1/order/:id')])).toBeUndefined();
  });
});

describe('buildDomainCoverage — the routes of a domain are those of the tags associated with it', () => {
  const appRoutes = [
    tagged('GET', '/v1/order/a', 'order'),
    tagged('GET', '/v1/order/b', 'order'),
    tagged('GET', '/v1/orders/refunds/x', 'refund'),
    tagged('POST', '/v1/orders/refunds/y', 'refund'),
    route('GET', '/v1/health'),
  ];
  const tagsOf = (entries: Record<string, string[]>) => new Map(Object.entries(entries));
  const domainCoverageOf = (actions: { domain: string; routes: HttpRoute[] }[], tags: Map<string, string[]>) =>
    buildDomainCoverage(appRoutes, actions, tags, { written: actions.flatMap((action) => action.routes) });

  it('counts in a domain every route of its tags, tested or not, whichever use case attaches it', () => {
    const cov = domainCoverageOf([{ domain: 'shipment', routes: [route('GET', '/v1/order/a')] }], tagsOf({ order: ['order'], shipment: [] }));

    expect(cov.perDomain).toEqual([{ domain: 'order', tags: ['order'], covered: 1, total: 2, percent: 50 }]);
    expect(cov.untestedInTestedDomains).toEqual([tagged('GET', '/v1/order/b', 'order')]);
  });

  it('lists the domains least covered first, whatever the order they were declared in', () => {
    const cov = domainCoverageOf(
      [
        { domain: 'order', routes: [route('GET', '/v1/order/a'), route('GET', '/v1/order/b')] },
        { domain: 'refund', routes: [route('GET', '/v1/orders/refunds/x')] },
      ],
      tagsOf({ order: ['order'], refund: ['refund'] }),
    );

    // order has both of its 2 routes tested (100%), refund 1 of its 2 (50%).
    expect(cov.perDomain.map(({ domain, percent }) => ({ domain, percent }))).toEqual([
      { domain: 'refund', percent: 50 },
      { domain: 'order', percent: 100 },
    ]);
  });

  it('counts once each route no domain claims, a tag two domains share leaving none of its routes outside', () => {
    const cov = domainCoverageOf([], tagsOf({ order: ['order'], billing: ['order'] }));

    expect(cov.routesOutsideDomains).toBe(3);
  });

  it('leaves a domain without a tag out of the routes, rather than measuring only what it covers', () => {
    const cov = domainCoverageOf([{ domain: 'order', routes: [route('GET', '/v1/order/a')] }], tagsOf({ order: [] }));

    expect(cov.perDomain).toEqual([]);
  });

  it('does not change the total of a domain when a test is added on a tag it does not claim', () => {
    const before = domainCoverageOf([{ domain: 'order', routes: [route('GET', '/v1/order/a')] }], tagsOf({ order: ['order'] }));
    const after = domainCoverageOf(
      [{ domain: 'order', routes: [route('GET', '/v1/order/a'), route('GET', '/v1/orders/refunds/x')] }],
      tagsOf({ order: ['order'] }),
    );

    expect(after.perDomain).toEqual(before.perDomain);
  });

  it('lists the routes of a tag no domain claims, untested ones only, then those without a tag, which carry none', () => {
    const cov = domainCoverageOf([{ domain: 'order', routes: [route('GET', '/v1/orders/refunds/x')] }], tagsOf({ order: ['order'] }));

    expect(cov.untestedApi).toEqual([
      { tag: 'refund', routes: [tagged('POST', '/v1/orders/refunds/y', 'refund')] },
      { routes: [route('GET', '/v1/health')] },
    ]);
    expect(cov.unclaimedTags).toEqual(['refund']);
  });

  it('suggests to a domain without a tag the unclaimed tags of the routes its use cases call', () => {
    const cov = domainCoverageOf(
      [{ domain: 'monitoring', routes: [route('GET', '/v1/orders/refunds/x'), route('GET', '/v1/order/a')] }],
      tagsOf({ order: ['order'], monitoring: [] }),
    );

    expect(cov.suggestions).toEqual([{ domain: 'monitoring', tags: ['refund'] }]);
  });

  it('counts a route attached by the same rule as the project: a scenario that passed playing its use case called it', () => {
    const played = { written: [route('GET', '/v1/order/a'), route('GET', '/v1/order/b')], plays: [{ declared: [route('GET', '/v1/order/a'), route('GET', '/v1/order/b')], calls: [{ method: 'GET', path: '/v1/order/a' }], proof: 'proven' as const }] };
    const actions = [{ domain: 'order', routes: played.written }];

    expect(buildDomainCoverage(appRoutes, actions, tagsOf({ order: ['order'] }), played).perDomain).toEqual([{ domain: 'order', tags: ['order'], covered: 1, total: 2, percent: 50 }]);
    expect(buildHttpCoverage(appRoutes, played.written, [], 0, [], played).covered).toBe(1);
  });
});

// The gauge of the project left the excluded routes out, the domains counted them: two totals of one page disagreed.
describe('the routes a project excludes, in its domains as in its gauge', () => {
  const appRoutes = [
    tagged('GET', '/v1/order/a', 'order'),
    tagged('GET', '/v1/order/b', 'order'),
    tagged('GET', '/internal/order/stats', 'order'),
    tagged('GET', '/internal/metrics', 'monitoring'),
    route('GET', '/internal/health'),
  ];
  const exclude = ['/internal/*'];
  const actions = [{ domain: 'order', routes: [route('GET', '/v1/order/a')] }];
  const played = { written: [route('GET', '/v1/order/a')] };
  const domains = buildDomainCoverage(appRoutes, actions, new Map([['order', ['order']]]), played, exclude);

  it('leave the total of their domain, as they leave the gauge of the project', () => {
    expect(domains.perDomain).toEqual([{ domain: 'order', tags: ['order'], covered: 1, total: 2, percent: 50 }]);
    expect(buildHttpCoverage(appRoutes, played.written, exclude, 0, [], played).total).toBe(2);
  });

  it('are listed among no routes left to test, nor counted outside the domains', () => {
    expect(domains.untestedInTestedDomains).toEqual([tagged('GET', '/v1/order/b', 'order')]);
    expect(domains.untestedApi).toEqual([]);
    expect(domains.unclaimedTags).toEqual([]);
    expect(domains.routesOutsideDomains).toBe(0);
  });

  it('still recognise the call of an action aiming at one of them, which is no orphan', () => {
    expect(buildHttpCoverage(appRoutes, [route('GET', '/internal/metrics')], exclude).orphans).toEqual([]);
  });
});

describe('the routes the suite plays', () => {
  const inventory = [route('GET', '/orders/{orderId}'), route('POST', '/orders'), route('POST', '/api/orders')];

  it('counts a route written when an action a scenario performs declares it, without a run', () => {
    const coverage = buildHttpCoverage(inventory, [route('POST', '/orders'), route('POST', '/api/orders')], [], 0, [], { written: [route('POST', '/orders')] });

    expect(coverage).toMatchObject({ covered: 1, written: 1 });
    expect(coverage.untested.map((r) => r.path)).toEqual(['/orders/{orderId}']);
  });

  it('covers with a run only the written routes a scenario that passed called', () => {
    const written = [route('POST', '/orders'), route('POST', '/api/orders')];
    const played = { written, plays: [{ declared: written, calls: [{ method: 'POST', path: '/orders' }], proof: 'proven' as const }] };
    const coverage = buildHttpCoverage(inventory, played.written, [], 0, [], played);

    expect(coverage).toMatchObject({ covered: 1, written: 2 });
  });

  it('does not cover a route that one scenario plays the use case of and another one calls', () => {
    const written = [route('POST', '/orders')];
    const played = {
      written,
      plays: [
        { declared: written, calls: [], proof: 'proven' as const },
        { declared: [], calls: [{ method: 'POST', path: '/orders' }], proof: 'proven' as const },
      ],
    };

    expect(buildHttpCoverage(inventory, written, [], 0, [], played)).toMatchObject({ covered: 0, written: 1 });
  });

  it('never proves a route no action declares, even called: it stays untested, told as called', () => {
    const coverage = buildHttpCoverage(inventory, [], [], 0, [{ method: 'GET', path: '/orders/o-1' }], { written: [], plays: [{ declared: [], calls: [{ method: 'GET', path: '/orders/o-1' }], proof: 'proven' as const }] });

    expect(coverage.covered).toBe(0);
    expect(coverage.calls?.called.map((r) => r.path)).toEqual(['/orders/{orderId}']);
  });
});

describe('a written route no scenario proved', () => {
  const inventory = [tagged('GET', '/orders/{orderId}', 'orders'), tagged('POST', '/orders', 'orders')];
  const written = [route('POST', '/orders')];
  const called = [{ method: 'POST', path: '/orders' }];
  const coverageWith = (plays: readonly { declared: HttpRoute[]; calls: { method: string; path: string }[]; proof: 'proven' | 'failed' | 'notPlayed' }[]) =>
    buildHttpCoverage(inventory, written, [], 0, called, { written, plays });

  it('is no longer untested when a scenario played its use case and failed, and is told failed', () => {
    const coverage = coverageWith([{ declared: written, calls: called, proof: 'failed' }]);

    expect(coverage).toMatchObject({ covered: 0, written: 1, notPlayed: 0, failed: 1 });
    expect(coverage.untested.map((r) => r.path)).toEqual(['/orders/{orderId}']);
    expect(coverage.calls?.called).toEqual([]);
  });

  it('is told not played when no scenario declaring it ran', () => {
    expect(coverageWith([])).toMatchObject({ covered: 0, written: 1, notPlayed: 1, failed: 0 });
    expect(coverageWith([{ declared: written, calls: [], proof: 'notPlayed' }])).toMatchObject({ notPlayed: 1, failed: 0 });
  });

  it('is told failed when one scenario failed on it and another did not play', () => {
    expect(coverageWith([{ declared: written, calls: [], proof: 'notPlayed' }, { declared: written, calls: called, proof: 'failed' }])).toMatchObject({ notPlayed: 0, failed: 1 });
  });

  it('is neither not played nor failed when a scenario that passed played its use case without calling it', () => {
    const coverage = coverageWith([{ declared: written, calls: [], proof: 'proven' }]);

    expect(coverage).toMatchObject({ covered: 0, written: 1, notPlayed: 0, failed: 0, uncalled: 1 });
    expect(coverage.untested.map((r) => r.path)).toEqual(['/orders/{orderId}']);
  });

  it('is covered only by a scenario that passed and called it', () => {
    expect(coverageWith([{ declared: written, calls: called, proof: 'failed' }, { declared: written, calls: called, proof: 'proven' }])).toMatchObject({ covered: 1, notPlayed: 0, failed: 0 });
  });

  it('stays out of the routes left to attach of its domain, whose breadth still counts only what is proven', () => {
    const played = { written, plays: [{ declared: written, calls: called, proof: 'failed' as const }] };
    const cov = buildDomainCoverage(inventory, [{ domain: 'orders', routes: written }], new Map([['orders', ['orders']]]), played);

    expect(cov.perDomain).toEqual([{ domain: 'orders', tags: ['orders'], covered: 0, total: 2, percent: 0 }]);
    expect(cov.untestedInTestedDomains.map((r) => r.path)).toEqual(['/orders/{orderId}']);
  });
});

describe('a route is attached as soon as a use case declares it', () => {
  const inventory = [route('GET', '/orders/{orderId}'), route('POST', '/orders'), route('POST', '/api/orders'), route('DELETE', '/orders/{orderId}')];
  const declared = [route('POST', '/orders'), route('POST', '/api/orders'), route('DELETE', '/orders/{orderId}')];
  const paths = (routes: readonly HttpRoute[]): string[] => routes.map((r) => `${r.method} ${r.path}`);

  it('lists as not attached only the routes no use case declares, whether a scenario plays the use case or not', () => {
    const coverage = buildHttpCoverage(inventory, declared, [], 0, [], { written: [route('POST', '/orders')] });

    expect(paths(coverage.untested)).toEqual(['GET /orders/{orderId}']);
    expect(coverage).toMatchObject({ attached: 3, written: 1, withoutScenario: 2, covered: 1 });
  });

  it('tells a declared route no scenario plays without scenario, never not played', () => {
    const played = { written: [route('POST', '/orders')], plays: [{ declared: [route('POST', '/orders')], calls: [], proof: 'notPlayed' as const }] };

    expect(buildHttpCoverage(inventory, declared, [], 0, [], played)).toMatchObject({ attached: 3, withoutScenario: 2, notPlayed: 1, failed: 0, uncalled: 0, covered: 0 });
  });

  it('accounts for every attached route: covered, without scenario, not played, failed or played without a call', () => {
    const playedRoutes = [route('POST', '/orders'), route('POST', '/api/orders'), route('DELETE', '/orders/{orderId}')];
    const played = {
      written: playedRoutes,
      plays: [
        { declared: [route('POST', '/orders')], calls: [{ method: 'POST', path: '/orders' }], proof: 'proven' as const },
        { declared: [route('POST', '/api/orders')], calls: [], proof: 'failed' as const },
        { declared: [route('DELETE', '/orders/{orderId}')], calls: [], proof: 'proven' as const },
      ],
    };
    const coverage = buildHttpCoverage(inventory, declared, [], 0, [], played);
    const { attached = 0, withoutScenario = 0, notPlayed = 0, failed = 0, uncalled = 0 } = coverage;

    expect(coverage).toMatchObject({ attached: 3, covered: 1, withoutScenario: 0, notPlayed: 0, failed: 1, uncalled: 1 });
    expect(coverage.covered + withoutScenario + notPlayed + failed + uncalled).toBe(attached);
  });

  it('names the routes it counts as covered and as attached, so that a history can tell which one moved', () => {
    const played = {
      written: [route('POST', '/orders')],
      plays: [{ declared: [route('POST', '/orders')], calls: [{ method: 'POST', path: '/orders' }], proof: 'proven' as const }],
    };
    const coverage = buildHttpCoverage(inventory, declared, [], 0, [], played);

    expect(paths(coverage.coveredRoutes ?? [])).toEqual(['POST /orders']);
    expect(paths(coverage.attachedRoutes ?? [])).toEqual(['POST /orders', 'POST /api/orders', 'DELETE /orders/{orderId}']);
  });

  it('names no route attached without knowing what the suite plays, as it counts none', () => {
    const coverage = buildHttpCoverage(inventory, declared);

    expect(coverage.attachedRoutes).toBeUndefined();
    expect(paths(coverage.coveredRoutes ?? [])).toEqual(['POST /orders', 'POST /api/orders', 'DELETE /orders/{orderId}']);
  });

  it('tells as called among the routes not attached only those no use case declares', () => {
    const calls = [{ method: 'DELETE', path: '/orders/o-1' }, { method: 'GET', path: '/orders/o-1' }];
    const coverage = buildHttpCoverage(inventory, declared, [], 0, calls, { written: [], plays: [{ declared: [], calls, proof: 'proven' as const }] });

    expect(paths(coverage.calls?.called ?? [])).toEqual(['GET /orders/{orderId}']);
    expect(coverage).toMatchObject({ attached: 3, withoutScenario: 3, covered: 0 });
  });

  it('leaves a route a domain claims out of its routes left to attach once a use case declares it, played or not', () => {
    const appRoutes = [tagged('GET', '/v1/order/a', 'order'), tagged('GET', '/v1/order/b', 'order')];
    const coverage = buildDomainCoverage(appRoutes, [{ domain: 'order', routes: [route('GET', '/v1/order/b')] }], new Map([['order', ['order']]]), { written: [] });

    expect(paths(coverage.untestedInTestedDomains)).toEqual(['GET /v1/order/a']);
    expect(coverage.perDomain).toEqual([{ domain: 'order', tags: ['order'], covered: 0, total: 2, percent: 0 }]);
  });
});
