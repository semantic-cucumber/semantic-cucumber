import { describe, expect, it } from 'vitest';
import { httpLinksOf, type CallHop, type ExpectedRoute, type ServiceRoutes } from '../../../../src/model/judgements/application/http-links';
import { routesReachedBy } from '../../../../src/model/judgements/application/reached-routes';

const routeOf = (written: string) => ({ method: written.split(' ')[0]!, path: written.split(' ')[1]! });
const served = (...routes: string[]) => routes.map(routeOf);
const reached = (call: string, ...inventory: string[]) => routesReachedBy(routeOf(call), served(...inventory)).map((route) => `${route.method} ${route.path}`);

describe('the served routes a call reaches', () => {
  it('reaches the route written in full rather than the one a parameter of which could stand for its segment', () => {
    expect(reached('GET /customers/me', 'GET /customers/me', 'GET /customers/{id}')).toEqual(['GET /customers/me']);
    expect(reached('GET /customers/me', 'GET /customers/{id}', 'GET /customers/me')).toEqual(['GET /customers/me']);
  });

  it('reaches, of two routes as literal as each other, the first the service lists', () => {
    expect(reached('GET /shops/main/open', 'GET /shops/{shop}/open', 'GET /shops/main/{state}')).toEqual(['GET /shops/{shop}/open']);
  });

  // A verb after a colon is no parameter: `:search` is written in full, as the coverage of a project reads it.
  it('tells apart two routes that end with a verb written after a colon', () => {
    expect(reached('POST /items:search', 'POST /items:batchGet', 'POST /items:search')).toEqual(['POST /items:search']);
  });

  it('reaches the route with a parameter where the caller writes one, not the one written in full beside it', () => {
    expect(reached('GET /customers/:id', 'GET /customers/me', 'GET /customers/{id}')).toEqual(['GET /customers/{id}']);
  });

  it('reaches a route whatever the names of its parameters, their writing and the case of its method', () => {
    expect(reached('GET /orders/:orderId/shipment', 'get /orders/{id}/shipment')).toEqual(['get /orders/{id}/shipment']);
  });

  it('reaches a route without the query the call carries', () => {
    expect(reached('GET /customers/me?full=true', 'GET /customers/me', 'GET /customers/{id}')).toEqual(['GET /customers/me']);
  });

  // The value the caller passes is unknown: its parameter may be that segment, and the call is no API of another application.
  it('reaches, when no route fits, those the parameter of the caller may stand for a segment of', () => {
    expect(reached('GET /customers/:id', 'GET /customers/me')).toEqual(['GET /customers/me']);
  });

  it('reaches nothing under another method, another length or another segment', () => {
    expect(reached('POST /customers/me', 'GET /customers/me')).toEqual([]);
    expect(reached('GET /customers/me/orders', 'GET /customers/me')).toEqual([]);
    expect(reached('GET /products/me', 'GET /customers/me')).toEqual([]);
  });
});

describe('the map of an application, on a route written in full beside one with a parameter', () => {
  const service = (name: string, http: ServiceRoutes) => ({ name, http });
  const calling = (system: string, written: string, operation: string): ExpectedRoute => ({ system, ...routeOf(written), operations: [operation] });
  const useCase = (name: string, routes: string[], calls: string[] = [], emits: string[] = []) => ({ name, routes: served(...routes), calls, emits, receives: [] });
  const customers = (over: Partial<ServiceRoutes> = {}) =>
    service('customers', {
      served: served('GET /customers/me', 'GET /customers/{id}'),
      expected: [],
      useCases: [useCase('Read my account', ['GET /customers/me'], [], ['AccountRead']), useCase("Read a customer's account", ['GET /customers/:id'])],
      ...over,
    });
  const storefront = (written: string) => service('storefront', { served: [], expected: [calling('customers', written, 'customers:read')] });
  const useCasesOf = (application: ReturnType<typeof httpLinksOf>) => application.flows[0]!.filter((hop): hop is CallHop => 'arrow' in hop).map((hop) => hop.useCases);

  it('names, in the flow of a call, the use case of the route it reaches alone', () => {
    expect(useCasesOf(httpLinksOf([storefront('GET /customers/me'), customers()]))).toEqual([['Read my account']]);
    expect(useCasesOf(httpLinksOf([storefront('GET /customers/:id'), customers()]))).toEqual([["Read a customer's account"]]);
  });

  it('names every use case that declares the route reached', () => {
    const twice = customers({
      useCases: [useCase('Read my account', ['GET /customers/me']), useCase('Check my account', ['GET /customers/me']), useCase("Read a customer's account", ['GET /customers/:id'])],
    });

    expect(useCasesOf(httpLinksOf([storefront('GET /customers/me'), twice]))).toEqual([['Read my account', 'Check my account']]);
  });

  it('names no use case when the route reached is declared by none, even beside one whose route it could overlap', () => {
    const undeclared = customers({ useCases: [useCase("Read a customer's account", ['GET /customers/:id'])] });

    expect(useCasesOf(httpLinksOf([storefront('GET /customers/me'), undeclared]))).toEqual([[]]);
  });

  it('leads to an event, among its causes, only the call that reaches the use case emitting it', () => {
    const edges = [{ eventId: 'AccountRead', fromService: 'customers', toService: 'mailer', toScenarios: 1 }];
    const mailer = service('mailer', { served: [], expected: [] });
    const callsLeadingTo = (written: string) =>
      httpLinksOf([storefront(written), customers(), mailer], edges).causes![0]!.flatMap((path) => path.filter((hop): hop is CallHop => 'arrow' in hop).map((hop) => hop.route.path));

    expect(callsLeadingTo('GET /customers/me')).toEqual(['/customers/me']);
    expect(callsLeadingTo('GET /customers/:id')).toEqual([]);
  });

  it('leaves ambiguous a route one service serves written in full and another through a parameter', () => {
    const application = httpLinksOf([
      service('storefront', { served: [], expected: [calling('identity', 'GET /customers/me', 'identity:read')] }),
      customers({ served: served('GET /customers/me') }),
      service('accounts', { served: served('GET /customers/{id}'), expected: [] }),
    ]);

    expect(application.ambiguous.map((doubt) => doubt.servers)).toEqual([['customers', 'accounts']]);
    expect(application.links).toEqual([]);
  });

  it('says unplayed the route of a link when the called service only plays the other', () => {
    const playing = (...played: string[]) => httpLinksOf([storefront('GET /customers/me'), customers({ played: served(...played) })]).links[0]?.unplayed?.map((route) => route.path);

    expect(playing('GET /customers/{id}')).toEqual(['/customers/me']);
    expect(playing('GET /customers/me')).toEqual([]);
  });

  it('tells no service calls the route played for a service actor when the only call reaches the other', () => {
    const byId = { method: 'GET', path: '/customers/{id}', scenarios: ['read.feature:3|read'] };
    const uncalledWhen = (written: string) => httpLinksOf([storefront(written), customers({ servedToServices: [byId] })]).uncalled;

    expect(uncalledWhen('GET /customers/me')).toEqual([{ toService: 'customers', routes: [byId] }]);
    expect(uncalledWhen('GET /customers/:id')).toEqual([]);
  });
});
