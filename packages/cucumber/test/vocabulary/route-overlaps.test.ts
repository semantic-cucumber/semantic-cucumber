import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../src/i18n';
import { describeRouteOverlaps, routeOverlaps, routesIntersect, type DeclaredRoute } from '../../src/vocabulary/route-overlaps';

const route = (system: string, operation: string, method: string, path: string, distinguishedByBody = false, address = ''): DeclaredRoute => ({
  system,
  backend: system.split(':')[0]!,
  operation,
  method,
  path,
  distinguishedByBody,
  address,
});

describe('whether one path could reach two routes', () => {
  it('sees two routes meet where a parameter stands for a literal segment', () => {
    expect(routesIntersect('/users/:id', '/users/me')).toBe(true);
    expect(routesIntersect('/users/:id', '/users/:userId')).toBe(true);
  });

  it('keeps routes apart whose segments differ, or whose lengths differ', () => {
    expect(routesIntersect('/users/:id', '/users/:id/orders')).toBe(false);
    expect(routesIntersect('/products/:sku', '/reservations')).toBe(false);
    expect(routesIntersect('/oauth/token', '/oauth/revoke')).toBe(false);
  });

  it('reads a parameter inside a segment as WireMock does, one segment with that literal around it', () => {
    expect(routesIntersect('/files/:name.pdf', '/files/report.pdf')).toBe(true);
    expect(routesIntersect('/files/:name.pdf', '/files/report.csv')).toBe(false);
  });

  it('ignores a query string, which a path pattern does not carry', () => {
    expect(routesIntersect('/search?q=1', '/search')).toBe(true);
  });
});

describe('the routes two systems share on one mock server', () => {
  it('finds two backends that answer the same call', () => {
    const overlaps = routeOverlaps([route('catalog:products', 'getToken', 'POST', '/oauth/token'), route('payments:refunds', 'getToken', 'post', '/oauth/token')]);

    expect(overlaps).toEqual([
      { method: 'POST', path: '/oauth/token', routes: [expect.objectContaining({ system: 'catalog:products' }), expect.objectContaining({ system: 'payments:refunds' })] },
    ]);
  });

  it('leaves alone two backends mocked at two addresses: their mount points tell their calls apart', () => {
    expect(routeOverlaps([route('catalog', 'getToken', 'POST', '/oauth/token', false, '/catalog'), route('payments', 'getToken', 'POST', '/oauth/token')])).toEqual([]);
  });

  it('still finds two backends mounted at one same address', () => {
    expect(routeOverlaps([route('catalog', 'getToken', 'POST', '/oauth/token', false, '/partners'), route('payments', 'getToken', 'POST', '/oauth/token', false, '/partners')])).toHaveLength(1);
  });

  it('leaves alone two views of one backend: one URL in the application, no call to tell apart', () => {
    expect(routeOverlaps([route('catalog:products', 'read', 'GET', '/products/:sku'), route('catalog:prices', 'read', 'GET', '/products/:sku')])).toEqual([]);
  });

  it('leaves alone the same path under two methods', () => {
    expect(routeOverlaps([route('catalog', 'read', 'GET', '/items/:id'), route('inventory', 'release', 'DELETE', '/items/:id')])).toEqual([]);
  });

  it('leaves alone two operations a body tells apart, as on one GraphQL endpoint', () => {
    expect(routeOverlaps([route('catalog', 'products', 'POST', '/graphql', true), route('payments', 'refund', 'POST', '/graphql', true)])).toEqual([]);
  });

  it('still finds them when only one of them is told apart by its body: a call that carries it reaches both', () => {
    expect(routeOverlaps([route('catalog', 'products', 'POST', '/graphql', true), route('payments', 'any', 'POST', '/graphql')])).toHaveLength(1);
  });

  it('names each shared route once, however many operations of a system it carries', () => {
    const overlaps = routeOverlaps([
      route('catalog', 'getToken', 'POST', '/oauth/token'),
      route('catalog', 'refreshToken', 'POST', '/oauth/token'),
      route('payments', 'getToken', 'POST', '/oauth/token'),
    ]);

    expect(overlaps.map(({ routes }) => routes.map(({ system, operation }) => `${system}.${operation}`))).toEqual([['catalog.getToken', 'payments.getToken']]);
  });
});

describe('why check and the run refuse a shared route', () => {
  const shared = () => routeOverlaps([route('catalog:products', 'getToken', 'POST', '/oauth/token'), route('payments:refunds', 'getToken', 'POST', '/oauth/token')]);

  it('names each shared route with its two operations, then the two ways out, in the words check uses', () => {
    expect(describeRouteOverlaps(shared(), createTranslator(CATALOGS.en, 'en'))).toEqual([
      '✖ 1 route of two external APIs cannot be told apart on the mock server they share: its stub, its coverage and "stub never called" could go to the wrong one.',
      '    POST /oauth/token   catalog:products.getToken · payments:refunds.getToken',
      '  → Give one of their backends a mount point of its own in semantic-cucumber.json (mocks.mountPoints: a path under the mock server, or another mock server) and point the application at it; or tell the two operations apart by their body (match.body).',
    ]);
  });

  it('says it in French to a French project', () => {
    expect(describeRouteOverlaps(shared(), createTranslator(CATALOGS.fr, 'fr'))[0]).toBe(
      "✖ 1 route de deux API externes ne se distingue pas sur le serveur de mocks qu'elles partagent : son mock, sa couverture et « mock jamais appelé » peuvent aller à la mauvaise.",
    );
  });

  it('says nothing when no route is shared', () => {
    expect(describeRouteOverlaps([], createTranslator(CATALOGS.en, 'en'))).toEqual([]);
  });
});
