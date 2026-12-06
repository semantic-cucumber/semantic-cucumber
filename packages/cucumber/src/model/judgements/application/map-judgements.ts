import type { ApplicationExchanges } from './application-exchanges';
import { NO_HTTP, type AmbiguousRoute, type ExpectedRoute, type OutsideApi, type UnmeasuredRoutes } from './http-links';
import { unscopedName } from '../../facts/project/package-name';

/** What the called service's run says of the routes of an HTTP arrow: those it never plays, those it cannot tell. */
export interface PlayedRoutes {
  readonly unplayed?: readonly ExpectedRoute[];
  readonly unmeasured?: UnmeasuredRoutes;
}

/** Whether the called service's own tests play a route of an arrow; none when its run does not tell. */
export type RouteVerdict = 'played' | 'unplayed' | 'unmeasured';

/** How far an HTTP arrow to a service is proven: by what its called service's run says of its routes. */
export type CallProof =
  | { readonly level: 'unmeasured'; readonly unmeasured: UnmeasuredRoutes }
  | { readonly level: 'route'; readonly by: 'declared' | 'played' }
  | { readonly level: 'unplayed'; readonly unplayed: readonly ExpectedRoute[] };

/** What a link of the map is: a call over HTTP, or an event (a pushed message among them). */
export type LinkKind = 'event' | 'http';

/** Unmeasured before unplayed: a run that cannot tell says nothing of what it played. */
export function routeVerdictOf(route: ExpectedRoute, call: PlayedRoutes): RouteVerdict | undefined {
  const among = (routes: readonly ExpectedRoute[]): boolean => routes.some((other) => other.method === route.method && other.path === route.path);
  if (call.unmeasured !== undefined && among(call.unmeasured.routes)) return 'unmeasured';
  if (call.unplayed === undefined) return undefined;
  return among(call.unplayed) ? 'unplayed' : 'played';
}

export function isNeverCalled(route: ExpectedRoute): boolean {
  return route.calls?.count === 0;
}

/**
 * The routes of an arrow as its label and its panel name them, in their order but those the run never called last:
 * past its room a label folds its last routes away, and one the run called must not be, behind one it never called.
 */
export function calledRoutesFirst(routes: readonly ExpectedRoute[]): ExpectedRoute[] {
  return [...routes.filter((route) => !isNeverCalled(route)), ...routes.filter(isNeverCalled)];
}

export function callProofOf(call: PlayedRoutes): CallProof {
  if (call.unmeasured !== undefined) return { level: 'unmeasured', unmeasured: call.unmeasured };
  if (call.unplayed === undefined) return { level: 'route', by: 'declared' };
  if (call.unplayed.length === 0) return { level: 'route', by: 'played' };
  return { level: 'unplayed', unplayed: call.unplayed };
}

/** The map greys a service with no link of the kind it shows. */
export function linkKindsOf(exchanges: ApplicationExchanges): Map<string, Set<LinkKind>> {
  const http = exchanges.http ?? NO_HTTP;
  const kinds = new Map<string, Set<LinkKind>>();
  const add = (service: string, kind: LinkKind) => kinds.set(service, (kinds.get(service) ?? new Set<LinkKind>()).add(kind));
  for (const edge of exchanges.edges) [edge.fromService, edge.toService].forEach((service) => add(service, 'event'));
  for (const event of exchanges.loose) add(event.fromService, 'event');
  for (const group of exchanges.incoming ?? []) [group.toService, ...(group.producer === undefined ? [] : [group.producer])].forEach((service) => add(service, 'event'));
  for (const link of http.links) [link.fromService, link.toService].forEach((service) => add(service, 'http'));
  for (const api of http.outside) add(api.fromService, 'http');
  for (const route of http.ambiguous) add(route.fromService, 'http');
  for (const group of http.uncalled ?? []) add(group.toService, 'http');
  return kinds;
}

/** What the map cannot draw, behind its warning button: the routes several services serve, the calls it cannot link. */
export function mapFlagsOf(exchanges: ApplicationExchanges): { readonly ambiguous: readonly AmbiguousRoute[]; readonly unlinked: readonly OutsideApi[] } {
  const http = exchanges.http ?? NO_HTTP;
  return { ambiguous: http.ambiguous, unlinked: outsideNamedLikeServicesOf(exchanges) };
}

/**
 * The external APIs named like a service of the application: almost always the service itself, its routes called
 * under a prefix it does not serve them at (a proxy's, a mount point the project does not declare).
 */
function outsideNamedLikeServicesOf(exchanges: ApplicationExchanges): OutsideApi[] {
  const names = new Set(exchanges.services.flatMap((service) => [service.name, unscopedName(service.name)]));
  return (exchanges.http?.outside ?? []).filter((api) => names.has(api.system));
}
