import { parseVariantName } from '../../../configuration/project/variant-names';
import type { HttpRoute } from '../../../analysis/declarations/actions';
import { callSampleOf, joinedSamples, type CallSample } from '../../facts/run/call-samples';
import { routeOfCall } from '../project/coverage/http-coverage';
import { reachesOneOf, routesReachedBy, useCasesReachedBy } from './reached-routes';
import { playedPartOfTheSuite, playedScenariosOf } from '../project/run/played-scenarios';
import { scenariosWithOneActOf, type ScenarioLists } from '../project/migration/scenarios-of-one-act';

/** What the run saw on a route: absent without a run, none for a route the run never called. */
export interface RouteCalls {
  readonly count: number;
  /** The keys of the scenarios that called it, as the run file names them (`feature:line|title`). */
  readonly scenarios: readonly string[];
  /** Some of the requests recorded, to read their payloads; absent when the run kept none. */
  readonly samples?: readonly CallSample[];
}

/** A route a service expects of one of its systems (`Operation.match`), under the backend that holds its URL. */
export interface ExpectedRoute {
  readonly system: string;
  readonly method: string;
  readonly path: string;
  readonly calls?: RouteCalls;
  /** The operations that declare it (`inventory:reservations:reserveStock`): what a use case names when it calls it. */
  readonly operations?: readonly string[];
}

/** A use case a service serves: the routes that trigger it, the operations of its systems it calls, its events. */
export interface ServedUseCase {
  readonly name: string;
  readonly routes: readonly HttpRoute[];
  readonly calls: readonly string[];
  /** Measured: what the scenarios playing it emitted, and what they were fed; a use case declares only the system. */
  readonly emits?: readonly string[];
  readonly receives?: readonly string[];
}

/** What a service's frozen model tells of HTTP: the routes it serves, unknown for an older model, and those it expects. */
export interface ServiceRoutes {
  readonly served?: readonly HttpRoute[];
  readonly expected: readonly ExpectedRoute[];
  /** Its pages listed, no routes published: where the application's users come in. */
  readonly front?: true;
  readonly useCases?: readonly ServedUseCase[];
  /** The served routes its own passing scenarios called in its last run; absent without a run, or without its calls. */
  readonly played?: readonly HttpRoute[];
  /** Why its last run cannot tell which of its routes its tests play, in full or in part; absent when it can. */
  readonly unmeasured?: UnmeasuredPlay;
  /** Those of them a scenario played with a service as its actor: another service calls them. */
  readonly servedToServices?: readonly RouteServedToServices[];
}

/**
 * Why a run cannot tell that a route is not played: its infra gave no address of the application, so none of its
 * calls was recorded; or it played part of the suite, and the rest may play the route.
 */
export type UnmeasuredPlay = { readonly cause: 'unrecordedCalls' } | { readonly cause: 'partialRun'; readonly played: number; readonly total: number };

/** The routes of a link its called service's last run could not tell played or not, and why. */
export interface UnmeasuredRoutes {
  readonly routes: readonly ExpectedRoute[];
  readonly why: UnmeasuredPlay;
}

/** A served route a passing scenario played with a service as its actor, and those scenarios, by their keys. */
export interface RouteServedToServices extends HttpRoute {
  readonly scenarios: readonly string[];
}

/** Routes a service plays for a service actor that no service of the application is tested calling. */
export interface UncalledRoutes {
  readonly toService: string;
  readonly routes: readonly RouteServedToServices[];
}

export interface HttpLink {
  readonly fromService: string;
  readonly toService: string;
  readonly routes: readonly ExpectedRoute[];
  /** Every route it carries is generic: two services may share it by coincidence, not by dependency. */
  readonly suspect: boolean;
  /** Its routes the called service's own tests never play; absent when that service's run does not tell. */
  readonly unplayed?: readonly ExpectedRoute[];
  /** Its routes the called service's last run cannot tell played or not: never counted among `unplayed`. */
  readonly unmeasured?: UnmeasuredRoutes;
}

/** The routes of a system no service of the application serves: an external API, drawn outside the services. */
export interface OutsideApi {
  readonly fromService: string;
  readonly system: string;
  readonly routes: readonly ExpectedRoute[];
  /** False while a service of the application does not publish its routes: it might be the one serving them. */
  readonly sure: boolean;
}

/** A route several services serve: which one the caller reaches cannot be told, so no link carries it. */
export interface AmbiguousRoute {
  readonly fromService: string;
  readonly route: ExpectedRoute;
  readonly servers: readonly string[];
}

/** A caller's routes that several services serve, its name for them choosing none: one arrow, to a question. */
export interface AmbiguousCall {
  readonly fromService: string;
  readonly routes: readonly ExpectedRoute[];
  /** Every service that serves one of its routes: those the call may reach. */
  readonly servers: readonly string[];
}

export function ambiguousCallsOf(ambiguous: readonly AmbiguousRoute[]): AmbiguousCall[] {
  const byCaller = new Map<string, { routes: ExpectedRoute[]; servers: Set<string> }>();
  for (const { fromService, route, servers } of ambiguous) {
    const known = byCaller.get(fromService) ?? { routes: [], servers: new Set<string>() };
    known.routes.push(route);
    servers.forEach((server) => known.servers.add(server));
    byCaller.set(fromService, known);
  }
  return [...byCaller].map(([fromService, { routes, servers }]) => ({ fromService, routes, servers: [...servers] }));
}

/** The HTTP arrows of the map in the order it draws them: links, external APIs, ambiguous calls. */
export function httpArrowsOf(http: ApplicationHttp): { readonly fromService: string; readonly routes: readonly ExpectedRoute[] }[] {
  return [...http.links, ...http.outside, ...ambiguousCallsOf(http.ambiguous)];
}

/** A system whose routes several services serve: one entry point in front of them, told as such, not an anomaly. */
export interface SpreadSystem {
  readonly fromService: string;
  readonly system: string;
  readonly toServices: readonly string[];
}

export interface ApplicationHttp {
  readonly links: readonly HttpLink[];
  readonly outside: readonly OutsideApi[];
  readonly ambiguous: readonly AmbiguousRoute[];
  readonly spread: readonly SpreadSystem[];
  /** For each arrow, links then external APIs, the flow a call along it starts, service after service. */
  readonly flows: readonly (readonly FlowHop[])[];
  /** For each event arrow given, in their order, the paths that lead to it, each from its origin to the arrow. */
  readonly causes?: readonly (readonly (readonly FlowHop[])[])[];
  /** Absent from an older map's data. */
  readonly uncalled?: readonly UncalledRoutes[];
}

/** A step of a flow: a call along an HTTP arrow, or an event along an event arrow. */
export type FlowHop = CallHop | EventHop;

/** A call: an arrow, the route it carries there, and the use cases of the called service it reaches. */
export interface CallHop {
  /** The arrow's rank, the links first, then the external APIs: the order the map draws them in. */
  readonly arrow: number;
  readonly route: ExpectedRoute;
  readonly useCases: readonly string[];
  readonly depth: number;
}

/** An event a reached use case emits, and the use cases of the service on the other end that receive it. */
export interface EventHop {
  readonly fromService: string;
  readonly toService: string;
  readonly eventId: string;
  readonly useCases: readonly string[];
  readonly depth: number;
}

/** An event arrow, as the flow follows it. */
export interface EventLink {
  readonly eventId: string;
  readonly fromService: string;
  readonly toService: string;
}

export const NO_HTTP: ApplicationHttp = { links: [], outside: [], ambiguous: [], spread: [], flows: [], causes: [], uncalled: [] };

/**
 * Each route a service expects, put on the one service of the application that serves it — route by route, never by
 * the system's name, which is a free label. A route several serve stays off the map, told; one none serves is external.
 */
export function httpLinksOf(
  services: readonly { readonly name: string; readonly http?: ServiceRoutes; readonly partner?: object }[],
  events: readonly EventLink[] = [],
): ApplicationHttp {
  const links: HttpLink[] = [];
  const outside: OutsideApi[] = [];
  const ambiguous: AmbiguousRoute[] = [];
  const spread: SpreadSystem[] = [];
  for (const caller of services) {
    const others = services.filter((service) => service.name !== caller.name);
    const sure = others.every((service) => service.http?.served !== undefined);
    const reached = new Map<string, ExpectedRoute[]>();
    const external = new Map<string, ExpectedRoute[]>();
    const reachedBySystem = new Map<string, Set<string>>();
    for (const route of mergedRoutes(caller.http?.expected ?? [])) {
      const servers = namedServer(route, serversOf(route, others));
      if (servers.length > 1) {
        ambiguous.push({ fromService: caller.name, route, servers });
      } else if (servers.length === 1) {
        appendTo(reached, servers[0]!, route);
        reachedBySystem.set(route.system, (reachedBySystem.get(route.system) ?? new Set()).add(servers[0]!));
      } else {
        appendTo(external, route.system, route);
      }
    }
    reached.forEach((routes, toService) => {
      const called = others.find((service) => service.name === toService)?.http;
      links.push({ fromService: caller.name, toService, routes, suspect: routes.every((route) => isGenericRoute(route.path)), ...playVerdictOf(routes, called) });
    });
    external.forEach((routes, system) => outside.push({ fromService: caller.name, system, routes, sure }));
    reachedBySystem.forEach((toServices, system) => {
      if (toServices.size > 1) spread.push({ fromService: caller.name, system, toServices: [...toServices] });
    });
  }
  const useCases = useCasesByService(services);
  const served = servedRoutesByService(services);
  return {
    links,
    outside,
    ambiguous,
    spread,
    flows: flowsOf([...links, ...outside], events, useCases, served),
    causes: causesOf(links, events, useCases, served),
    uncalled: uncalledRoutesOf(services, links, ambiguous),
  };
}

/** A partner's callers live in its own application: its routes played for a service are none of this map's holes. */
function uncalledRoutesOf(
  services: readonly { readonly name: string; readonly http?: ServiceRoutes; readonly partner?: object }[],
  links: readonly HttpLink[],
  ambiguous: readonly AmbiguousRoute[],
): UncalledRoutes[] {
  return services.flatMap((service) => {
    if (service.partner !== undefined) return [];
    const called = [
      ...links.filter((link) => link.toService === service.name).flatMap((link) => link.routes),
      ...ambiguous.filter((doubt) => doubt.servers.includes(service.name)).map((doubt) => doubt.route),
    ];
    const served = service.http?.served ?? [];
    const routes = (service.http?.servedToServices ?? []).filter((route) => !called.some((call) => reachesOneOf(call, [route], served)));
    return routes.length === 0 ? [] : [{ toService: service.name, routes }];
  });
}

/**
 * The services that serve a route, those of the application before its partners: a partner is only one when
 * it alone serves the route; served by several partners, the API stays unknown.
 */
function serversOf(route: ExpectedRoute, others: readonly { readonly name: string; readonly http?: ServiceRoutes; readonly partner?: object }[]): string[] {
  const serving = others.filter((service) => routesReachedBy(route, service.http?.served ?? []).length > 0);
  const inside = serving.filter((service) => service.partner === undefined);
  if (inside.length > 0) return inside.map((service) => service.name);
  return serving.length === 1 ? [serving[0]!.name] : [];
}

/**
 * Of the services that serve a route, the one its caller names as the system it expects it of: a service that relays
 * the route to another service does not make the call ambiguous. All of them when the name tells none.
 */
function namedServer(route: ExpectedRoute, servers: readonly string[]): readonly string[] {
  return servers.includes(route.system) ? [route.system] : servers;
}

/**
 * The flow a call along each arrow starts: the use cases of the called service whose route it reaches, then
 * the arrows out of that service carrying a route those use cases call, and the event arrows out of it carrying an event
 * they emit, to the use cases that receive it, and so on. Only what a use case declares or was measured doing is
 * followed: a service's other calls are not part of this flow. A step already taken is not taken again.
 */
function flowsOf(arrows: readonly (HttpLink | OutsideApi)[], events: readonly EventLink[], useCasesOf: ReadonlyMap<string, readonly ServedUseCase[]>, servedBy: ServedRoutes): FlowHop[][] {
  return arrows.map((_, first) => {
    const hops: FlowHop[] = [];
    const seen = new Set<string>();
    // Depth first: each step right under the one that leads to it.
    const onward = (service: string, reached: readonly ServedUseCase[], depth: number): void => {
      const called = new Set(reached.flatMap((useCase) => useCase.calls));
      arrows.forEach((next, index) => {
        if (next.fromService !== service) return;
        for (const route of next.routes) if ((route.operations ?? []).some((operation) => called.has(operation))) call(index, route, depth);
      });
      const emitted = new Set(reached.flatMap((useCase) => useCase.emits ?? []));
      for (const link of events) if (link.fromService === service && emitted.has(link.eventId)) event(link, depth);
    };
    const call = (arrow: number, route: ExpectedRoute, depth: number): void => {
      if (!firstTime(seen, `call ${arrow} ${route.method} ${route.path}`)) return;
      const callee = arrows[arrow]!;
      const reached = 'toService' in callee ? useCasesReachedBy(route, useCasesOf.get(callee.toService) ?? [], servedBy.get(callee.toService) ?? []) : [];
      hops.push({ arrow, route, useCases: reached.map((useCase) => useCase.name), depth });
      if ('toService' in callee) onward(callee.toService, reached, depth + 1);
    };
    const event = (link: EventLink, depth: number): void => {
      if (!firstTime(seen, eventKey(link))) return;
      const reached = (useCasesOf.get(link.toService) ?? []).filter((useCase) => (useCase.receives ?? []).includes(link.eventId));
      hops.push({ fromService: link.fromService, toService: link.toService, eventId: link.eventId, useCases: reached.map((useCase) => useCase.name), depth });
      onward(link.toService, reached, depth + 1);
    };
    for (const route of arrows[first]!.routes) call(first, route, 0);
    return hops;
  });
}

type ServedRoutes = ReadonlyMap<string, readonly HttpRoute[]>;

/** Under one name, as the use cases are: a service seen twice serves what either of its models tells. */
function servedRoutesByService(services: readonly { readonly name: string; readonly http?: ServiceRoutes }[]): ServedRoutes {
  const served = new Map<string, HttpRoute[]>();
  for (const service of services) served.set(service.name, [...(served.get(service.name) ?? []), ...(service.http?.served ?? [])]);
  return served;
}

/** Two projects of one name are one service seen twice (two clones): their use cases join, the last never hides the first. */
function useCasesByService(services: readonly { readonly name: string; readonly http?: ServiceRoutes }[]): Map<string, ServedUseCase[]> {
  const useCasesOf = new Map<string, ServedUseCase[]>();
  for (const service of services) useCasesOf.set(service.name, [...(useCasesOf.get(service.name) ?? []), ...(service.http?.useCases ?? [])]);
  return useCasesOf;
}

/**
 * What leads to each event arrow, the flow read backwards: the use cases of the emitter that emit the event,
 * the HTTP arrows into it carrying a route they serve and the event arrows into it carrying an event they receive, then
 * from the service upstream the use cases that call that route or emit that event, and so on. One path per branch, each
 * from its origin to the arrow; a path takes no step twice, so a chain that loops stops where it closes, while two
 * branches that share their first steps each keep them.
 */
function causesOf(links: readonly HttpLink[], events: readonly EventLink[], useCasesOf: ReadonlyMap<string, readonly ServedUseCase[]>, servedBy: ServedRoutes): FlowHop[][][] {
  const ofService = (service: string) => useCasesOf.get(service) ?? [];
  return events.map((arrow) => {
    // The paths that end entering `service` and reach one of `reached`, each listed from its origin; `taken` is the path below.
    const leadingTo = (service: string, reached: readonly ServedUseCase[], taken: ReadonlySet<string>): UnplacedHop[][] => {
      const paths: UnplacedHop[][] = [];
      links.forEach((link, index) => {
        if (link.toService !== service) return;
        for (const route of link.routes) {
          const serving = useCasesReachedBy(route, reached, servedBy.get(service) ?? []);
          const key = `call ${index} ${route.method} ${route.path}`;
          if (serving.length === 0 || taken.has(key)) continue;
          const callers = ofService(link.fromService).filter((useCase) => (route.operations ?? []).some((operation) => useCase.calls.includes(operation)));
          paths.push(...prefixed(leadingTo(link.fromService, callers, new Set([...taken, key])), { arrow: index, route, useCases: serving.map((useCase) => useCase.name) }));
        }
      });
      for (const link of events) {
        const receiving = reached.filter((useCase) => (useCase.receives ?? []).includes(link.eventId));
        if (link.toService !== service || receiving.length === 0 || taken.has(eventKey(link))) continue;
        const emitters = ofService(link.fromService).filter((useCase) => (useCase.emits ?? []).includes(link.eventId));
        paths.push(...prefixed(leadingTo(link.fromService, emitters, new Set([...taken, eventKey(link)])), { ...link, useCases: receiving.map((useCase) => useCase.name) }));
      }
      return paths;
    };
    const emitters = ofService(arrow.fromService).filter((useCase) => (useCase.emits ?? []).includes(arrow.eventId));
    const receivers = ofService(arrow.toService).filter((useCase) => (useCase.receives ?? []).includes(arrow.eventId));
    const last = { fromService: arrow.fromService, toService: arrow.toService, eventId: arrow.eventId, useCases: receivers.map((useCase) => useCase.name) };
    return prefixed(leadingTo(arrow.fromService, emitters, new Set([eventKey(arrow)])), last).map((path) => path.map((hop, depth) => ({ ...hop, depth }) as FlowHop));
  });
}

/** A step of a path before it is numbered: its place is known once the whole path is. */
type UnplacedHop = Omit<CallHop, 'depth'> | Omit<EventHop, 'depth'>;

/** Each path that leads upstream, the step it leads to after it; the step alone when nothing leads to it. */
function prefixed(upstream: readonly UnplacedHop[][], step: UnplacedHop): UnplacedHop[][] {
  return upstream.length === 0 ? [[step]] : upstream.map((path) => [...path, step]);
}

function eventKey(link: EventLink): string {
  return `event ${link.fromService} ${link.toService} ${link.eventId}`;
}

function firstTime(seen: Set<string>, key: string): boolean {
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
}

/** What the called service's last run says of the routes a link carries: only what it measured is said unplayed. */
function playVerdictOf(routes: readonly ExpectedRoute[], called: ServiceRoutes | undefined): Pick<HttpLink, 'unplayed' | 'unmeasured'> {
  const notPlayed = (played: readonly HttpRoute[]): ExpectedRoute[] => routes.filter((route) => !reachesOneOf(route, played, called?.served ?? []));
  if (called?.unmeasured === undefined) return called?.played === undefined ? {} : { unplayed: notPlayed(called.played) };
  const unseen = notPlayed(called.played ?? []);
  return { unplayed: [], ...(unseen.length === 0 ? {} : { unmeasured: { routes: unseen, why: called.unmeasured } }) };
}

const GENERIC_ENDINGS = new Set(['health', 'healthz', 'healthcheck', 'livez', 'readyz', 'live', 'ready', 'liveness', 'readiness', 'ping', 'status', 'metrics', 'version', 'info']);

/** A route most services answer alike — health, status, metrics, the root: sharing one proves no dependency. */
export function isGenericRoute(path: string): boolean {
  const segments = path.split('?')[0]!.split('/').filter((segment) => segment.length > 0);
  if (segments.length === 0) return true;
  return segments.length <= 2 && GENERIC_ENDINGS.has(segments[segments.length - 1]!.toLowerCase()) && !segments.some(isParameter);
}

/**
 * What a service's frozen model tells of HTTP; none without a model. `declared` is the API the project declares, read
 * anew by the server: what the model lacks when its run could not read it.
 */
export function serviceRoutesOf(model: unknown, declared?: readonly HttpRoute[]): ServiceRoutes | undefined {
  if (typeof model !== 'object' || model === null) return undefined;
  const glimpse = model as RoutesGlimpse;
  const served = Array.isArray(glimpse.http?.routes) ? glimpse.http.routes.filter(isRoute) : declared !== undefined ? [...declared] : frontServesNoApi(glimpse) ? [] : undefined;
  const unmeasured = unmeasuredPlayOf(glimpse);
  const played =
    served === undefined || glimpse.execution?.byScenario === undefined || unmeasured?.cause === 'unrecordedCalls' ? undefined : playedRoutesOf(glimpse.execution.byScenario, served);
  const servedToServices = served === undefined || glimpse.execution?.byScenario === undefined ? [] : routesServedToServicesOf(glimpse, glimpse.execution.byScenario, served);
  const calls = glimpse.execution?.byScenario === undefined ? undefined : callsByOperation(glimpse.execution.byScenario);
  const useCases = (glimpse.actions ?? []).flatMap((action) =>
    typeof action.name === 'string' ? [servedUseCaseOf(action as ActionGlimpse & { name: string }, scenariosWithOneActOf(glimpse))] : [],
  );
  const expected = (glimpse.apis ?? []).flatMap((api) =>
    (api.endpoints ?? []).flatMap((endpoint) => {
      if (typeof endpoint.method !== 'string' || typeof endpoint.path !== 'string') return [];
      const system = typeof api.backend === 'string' ? api.backend : String(api.system);
      const seen = calls === undefined ? undefined : (calls.get(String(endpoint.key)) ?? { count: 0, scenarios: [] });
      return [{ system, method: endpoint.method.toUpperCase(), path: endpoint.path, ...(seen === undefined ? {} : { calls: seen }), operations: [String(endpoint.key)] }];
    }),
  );
  return {
    ...(served === undefined ? {} : { served }),
    expected,
    ...(frontServesNoApi(glimpse) ? { front: true as const } : {}),
    ...(useCases.length === 0 ? {} : { useCases }),
    ...(played === undefined ? {} : { played }),
    ...(served === undefined || served.length === 0 || unmeasured === undefined ? {} : { unmeasured }),
    ...(servedToServices.length === 0 ? {} : { servedToServices }),
  };
}

// An older model does not say whether its calls were recorded: read as before, from what it holds.
function unmeasuredPlayOf(glimpse: RoutesGlimpse): UnmeasuredPlay | undefined {
  const execution = glimpse.execution;
  if (execution?.byScenario === undefined) return undefined;
  if (execution.sutCallsUnrecorded === true) return { cause: 'unrecordedCalls' };
  const played = playedScenariosOf(glimpse);
  return played !== undefined && playedPartOfTheSuite(glimpse) ? { cause: 'partialRun', ...played } : undefined;
}

function routesServedToServicesOf(glimpse: RoutesGlimpse, scenarios: Readonly<Record<string, ScenarioCalls>>, served: readonly HttpRoute[]): RouteServedToServices[] {
  const kinds = glimpse.actorKinds ?? {};
  const playedByService = new Set(
    scenariosWithOneActOf(glimpse).flatMap((scenario) =>
      typeof scenario.key === 'string' && (scenario.actors ?? []).some((actor) => typeof actor === 'string' && kinds[actor] === 'service') ? [scenario.key] : [],
    ),
  );
  const byRoute = new Map<HttpRoute, string[]>();
  for (const [key, scenario] of Object.entries(scenarios)) {
    if (scenario.status !== 'passed' || !playedByService.has(key)) continue;
    for (const call of scenario.sutCalls ?? []) {
      const route = routeOfCall(call, served);
      if (route === undefined) continue;
      const keys = byRoute.get(route) ?? [];
      if (!keys.includes(key)) byRoute.set(route, [...keys, key]);
    }
  }
  return [...byRoute].map(([route, keys]) => ({ method: route.method, path: route.path, scenarios: keys }));
}

/** The served routes the requests of its passing scenarios reached: what its own tests play of its API. */
function playedRoutesOf(scenarios: Readonly<Record<string, ScenarioCalls>>, served: readonly HttpRoute[]): HttpRoute[] {
  const reached = Object.values(scenarios)
    .filter((scenario) => scenario.status === 'passed')
    .flatMap((scenario) => (scenario.sutCalls ?? []).flatMap((call) => routeOfCall(call, served) ?? []));
  return [...new Set(reached)];
}

/** The operations a use case calls, as its dependencies name them (`inventory.reserveStock` of `inventory:reservations`). */
function servedUseCaseOf(action: ActionGlimpse & { readonly name: string }, scenarios: readonly ScenarioGlimpse[]): ServedUseCase {
  const calls = (action.dependencies ?? []).flatMap((dependency) =>
    (dependency.ops ?? []).flatMap((operation) => (typeof dependency.system === 'string' && operation.includes('.') ? [`${dependency.system}:${operation.slice(operation.lastIndexOf('.') + 1)}`] : [])),
  );
  const playing = scenarios.filter((scenario) => Array.isArray(scenario.actions) && scenario.actions.includes(action.name));
  return {
    name: action.name,
    routes: (action.routes ?? []).filter(isRoute),
    calls,
    emits: eventIdsOf(playing.map((scenario) => scenario.emittedEvents)),
    receives: eventIdsOf(playing.map((scenario) => scenario.events)),
  };
}

function eventIdsOf(lists: readonly (readonly unknown[] | undefined)[]): string[] {
  return [...new Set(lists.flatMap((ids) => (ids ?? []).filter((id): id is string => typeof id === 'string')))];
}

/** A scenario as the flow reads it: the use cases it plays, the events it emitted and those it was fed. */
interface ScenarioGlimpse {
  readonly key?: unknown;
  readonly actors?: readonly unknown[];
  readonly actions?: readonly unknown[];
  readonly emittedEvents?: readonly unknown[];
  readonly events?: readonly unknown[];
}

interface ActionGlimpse {
  readonly name?: unknown;
  readonly routes?: readonly unknown[];
  readonly dependencies?: readonly { readonly system?: unknown; readonly ops?: readonly string[] }[];
}

/** A front, its pages listed and no routes published, serves the pages, not an API another service calls. */
export function isFrontModel(model: unknown): boolean {
  return typeof model === 'object' && model !== null && frontServesNoApi(model as RoutesGlimpse);
}

function frontServesNoApi(glimpse: RoutesGlimpse): boolean {
  return glimpse.http === null && Array.isArray(glimpse.pages) && glimpse.pages.length > 0;
}

/** The part of a frozen model the HTTP links read. */
interface RoutesGlimpse extends ScenarioLists<ScenarioGlimpse> {
  readonly pages?: readonly unknown[];
  readonly actions?: readonly ActionGlimpse[];
  readonly actorKinds?: Readonly<Record<string, unknown>>;
  readonly http?: { readonly routes?: readonly unknown[] } | null;
  readonly apis?: readonly { readonly system?: unknown; readonly backend?: unknown; readonly endpoints?: readonly { readonly key?: unknown; readonly method?: unknown; readonly path?: unknown }[] }[];
  readonly execution?: { readonly byScenario?: Readonly<Record<string, ScenarioCalls>>; readonly sutCallsUnrecorded?: boolean } | null;
}

interface ScenarioCalls {
  readonly status?: string;
  readonly sutCalls?: readonly { readonly method: string; readonly path: string }[];
  readonly consumedQueries?: readonly OperationCalls[];
  readonly observedEffects?: readonly OperationCalls[];
  /** Every call of the act on a declared operation, from the mocks' journal: absent from a run before d20. */
  readonly outboundCalls?: readonly { readonly operation?: unknown; readonly count?: unknown }[];
}

interface OperationCalls {
  readonly system?: unknown;
  readonly change?: { readonly kind?: unknown; readonly count?: unknown };
  readonly samples?: readonly unknown[];
}

/** A call reaches both the queries the When consumed and the effects measured: each scenario counts it once. */
function callsByOperation(scenarios: Readonly<Record<string, ScenarioCalls>>): Map<string, RouteCalls> {
  const totals = new Map<string, RouteCalls>();
  for (const [key, scenario] of Object.entries(scenarios)) {
    const inScenario = new Map<string, number>();
    const recorded = new Map<string, Set<string>>();
    for (const entry of [...(scenario.consumedQueries ?? []), ...(scenario.observedEffects ?? [])]) {
      if (typeof entry.system !== 'string' || entry.change?.kind !== 'entries' || typeof entry.change.count !== 'number') continue;
      inScenario.set(entry.system, Math.max(inScenario.get(entry.system) ?? 0, entry.change.count));
      const raws = recorded.get(entry.system) ?? new Set<string>();
      (entry.samples ?? []).forEach((raw) => typeof raw === 'string' && raws.add(raw));
      recorded.set(entry.system, raws);
    }
    if (scenario.outboundCalls !== undefined) {
      // The journal sees a call any mock answered, a base response included: the lists above only those the scenario stubbed.
      inScenario.clear();
      for (const call of scenario.outboundCalls) {
        if (typeof call.operation === 'string' && typeof call.count === 'number') inScenario.set(call.operation, call.count);
      }
    }
    inScenario.forEach((count, operation) => {
      const total = totals.get(operation) ?? { count: 0, scenarios: [] };
      const samples = [...(recorded.get(operation) ?? [])].flatMap((raw) => callSampleOf(raw, key) ?? []);
      // A scenario played by several ways of doing is one scenario: its executions add their calls, not their names.
      const scenarios = [...new Set([...total.scenarios, parseVariantName(key).scenario])];
      totals.set(operation, { count: total.count + count, scenarios, ...joinedSamples(total.samples, samples) });
    });
  }
  return totals;
}

/** One route per system, method and path: several operations of a system may share it, their calls added up. */
function mergedRoutes(routes: readonly ExpectedRoute[]): ExpectedRoute[] {
  const merged = new Map<string, ExpectedRoute>();
  for (const route of routes) {
    const key = `${route.system} ${route.method} ${route.path}`;
    const known = merged.get(key);
    merged.set(key, known === undefined ? route : { ...known, ...addedCalls(known.calls, route.calls), ...joinedOperations(known.operations, route.operations) });
  }
  return [...merged.values()];
}

function joinedOperations(left: readonly string[] | undefined, right: readonly string[] | undefined): { operations?: readonly string[] } {
  return left === undefined && right === undefined ? {} : { operations: [...new Set([...(left ?? []), ...(right ?? [])])] };
}

function addedCalls(left: RouteCalls | undefined, right: RouteCalls | undefined): { calls?: RouteCalls } {
  if (left === undefined || right === undefined) return left === undefined && right === undefined ? {} : { calls: left ?? right! };
  return { calls: { count: left.count + right.count, scenarios: [...new Set([...left.scenarios, ...right.scenarios])], ...joinedSamples(left.samples, right.samples) } };
}

function appendTo(map: Map<string, ExpectedRoute[]>, key: string, route: ExpectedRoute): void {
  map.set(key, [...(map.get(key) ?? []), route]);
}

function isParameter(segment: string): boolean {
  return segment.startsWith(':') || segment.startsWith('{');
}

function isRoute(value: unknown): value is HttpRoute {
  return typeof value === 'object' && value !== null && typeof (value as HttpRoute).method === 'string' && typeof (value as HttpRoute).path === 'string';
}
