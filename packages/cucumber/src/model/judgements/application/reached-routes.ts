import type { HttpRoute } from '../../../analysis/declarations/actions';
import { routesIntersect } from '../../../vocabulary/route-overlaps';
import { routeOfCall } from '../project/coverage/http-coverage';

interface WrittenRoute {
  readonly method: string;
  readonly path: string;
}

/** OpenAPI writes `{sku}` where the route of an operation writes `:sku`. */
function withColonParameters(path: string): string {
  return path.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, ':$1');
}

/**
 * One route under its two writings and whatever its parameters are named. A parameter fills its segment, as the
 * coverage of a project reads it: the verb of `/items:search` is written in full.
 */
function signatureOf(route: WrittenRoute): string {
  const segments = route.path.split('/').map((segment) => (segment.startsWith(':') || segment.startsWith('{') ? ':' : segment));
  return `${route.method.toUpperCase()} ${segments.join('/')}`;
}

function mayOverlap(route: WrittenRoute, call: WrittenRoute): boolean {
  return route.method.toUpperCase() === call.method.toUpperCase() && routesIntersect(withColonParameters(route.path), withColonParameters(call.path));
}

/**
 * The routes a service serves that a call reaches: the one it fits, the most literal first, as the coverage of a
 * project credits it, `/customers/me` being no `/customers/:id`. Failing that, those it may overlap: the value a
 * caller gives its own parameter is unknown, and the call stays one of that service.
 */
export function routesReachedBy<Route extends HttpRoute>(call: WrittenRoute, served: readonly Route[]): Route[] {
  const fitted = routeOfCall({ method: call.method, path: call.path.split('?')[0]! }, served);
  if (fitted === undefined) return served.filter((route) => mayOverlap(route, call));
  return served.filter((route) => signatureOf(route) === signatureOf(fitted));
}

/** Whether one of these routes is among those the call reaches at the service that serves `served`. */
export function reachesOneOf(call: WrittenRoute, routes: readonly WrittenRoute[], served: readonly HttpRoute[]): boolean {
  const reached = new Set(routesReachedBy(call, served).map(signatureOf));
  return routes.some((route) => reached.has(signatureOf(route)));
}

/**
 * The use cases a call launches at a service: those that declare a route it reaches. A use case writes its route its
 * own way, so each is first brought to the served route it stands for.
 */
export function useCasesReachedBy<UseCase extends { readonly routes: readonly HttpRoute[] }>(call: WrittenRoute, useCases: readonly UseCase[], served: readonly HttpRoute[]): UseCase[] {
  return useCases.filter((useCase) => reachesOneOf(call, useCase.routes.flatMap((declared) => routesReachedBy(declared, served)), served));
}
