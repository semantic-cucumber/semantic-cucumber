import type { ApplicationExchanges } from './application-exchanges';
import type { ExpectedRoute, RouteServedToServices, UnmeasuredPlay } from './http-links';

/** What no test of the application plays yet, arrow by arrow: where a test is missing, and what it would cover. */
export type MapHole = UnreceivedEventHole | UnplayedRouteHole | UnmeasuredRouteHole | UncalledRouteHole;

/** An event a service emits that no service of the application is tested receiving: its receiver is to be found. */
export interface UnreceivedEventHole {
  /** Stable across runs while the hole stays: what a skill or a button designates it by. */
  readonly id: string;
  readonly kind: 'unreceivedEvent';
  readonly fromService: string;
  readonly eventId: string;
}

/** A route a service is tested calling that the called service's own tests never play. */
export interface UnplayedRouteHole {
  /** Stable across runs while the hole stays: what a skill or a button designates it by. */
  readonly id: string;
  readonly kind: 'unplayedRoute';
  readonly fromService: string;
  readonly toService: string;
  readonly route: ExpectedRoute;
}

/**
 * A route a service is tested calling that the called service's last run cannot tell played or not: closed by the
 * called service's configuration or a full run, never by a test.
 */
export interface UnmeasuredRouteHole {
  /** Stable across runs while the hole stays: what a skill or a button designates it by. */
  readonly id: string;
  readonly kind: 'unmeasuredRoute';
  readonly fromService: string;
  readonly toService: string;
  readonly route: ExpectedRoute;
  readonly why: UnmeasuredPlay;
}

/** A route a service plays for a service actor that no service of the application is tested calling: its caller is to be found. */
export interface UncalledRouteHole {
  /** Stable across runs while the hole stays: what a skill or a button designates it by. */
  readonly id: string;
  readonly kind: 'uncalledRoute';
  readonly toService: string;
  readonly route: RouteServedToServices;
}

export function holesOf(exchanges: ApplicationExchanges): MapHole[] {
  const partners = new Set(exchanges.services.flatMap((service) => (service.partner === undefined ? [] : [service.name])));
  const unreceived = exchanges.loose
    .filter((event) => !partners.has(event.fromService))
    .map((event): MapHole => ({ id: `unreceivedEvent:${event.fromService}:${event.eventId}`, kind: 'unreceivedEvent', fromService: event.fromService, eventId: event.eventId }));
  const unplayed = (exchanges.http?.links ?? []).flatMap((link) =>
    (link.unplayed ?? []).map(
      (route): MapHole => ({ id: `unplayedRoute:${link.fromService}>${link.toService}:${route.method} ${route.path}`, kind: 'unplayedRoute', fromService: link.fromService, toService: link.toService, route }),
    ),
  );
  const unmeasured = (exchanges.http?.links ?? []).flatMap((link) =>
    (link.unmeasured?.routes ?? []).map(
      (route): MapHole => ({
        id: `unmeasuredRoute:${link.fromService}>${link.toService}:${route.method} ${route.path}`,
        kind: 'unmeasuredRoute',
        fromService: link.fromService,
        toService: link.toService,
        route,
        why: link.unmeasured!.why,
      }),
    ),
  );
  const uncalled = (exchanges.http?.uncalled ?? []).flatMap((group) =>
    group.routes.map((route): MapHole => ({ id: `uncalledRoute:${group.toService}:${route.method} ${route.path}`, kind: 'uncalledRoute', toService: group.toService, route })),
  );
  return [...unreceived, ...unplayed, ...unmeasured, ...uncalled];
}

/** The kinds of hole, in the order the map and the terminal list them. */
const HOLE_KINDS: readonly MapHole['kind'][] = ['unreceivedEvent', 'unplayedRoute', 'unmeasuredRoute', 'uncalledRoute'];

/** The holes of each kind that has some, in the order of the kinds. */
export function holeGroupsOf<Hole extends { readonly kind: MapHole['kind'] }>(holes: readonly Hole[]): { readonly kind: MapHole['kind']; readonly holes: readonly Hole[] }[] {
  return HOLE_KINDS.flatMap((kind) => {
    const ofKind = holes.filter((hole) => hole.kind === kind);
    return ofKind.length === 0 ? [] : [{ kind, holes: ofKind }];
  });
}
