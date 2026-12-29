import type { HttpRoute } from '../../../analysis/declarations/actions';
import { linkReports, type CrossServiceEdge } from '../../facts/project/cross-service';
import { httpLinksOf, serviceRoutesOf, type ApplicationHttp, type ServiceRoutes } from './http-links';
import { unscopedName } from '../../facts/project/package-name';

/** What a service's frozen model tells of its events: those it emits, those it receives. */
export interface ServiceEvents {
  readonly name: string;
  readonly emitted: readonly string[];
  /** `producer`: the emitter the receiver declares for it, a name it chose — not necessarily a project's. */
  readonly received: readonly { readonly id: string; readonly scenarios: number; readonly producer?: string }[];
}

/** An event a service emits that no service of the application is tested receiving. */
export interface LooseEvent {
  readonly eventId: string;
  readonly fromService: string;
}

/**
 * Events a service receives that no service of the application emits in its tests: they come from outside,
 * from the emitter the receiver declares, or from nobody it names.
 */
export interface IncomingEvents {
  readonly toService: string;
  readonly producer?: string;
  readonly eventIds: readonly string[];
}

/**
 * A project outside the application that exchanges with it: drawn beside its services, named with its own
 * application, or none.
 */
export interface Partnership {
  readonly application?: string;
}

/** A service as the map reads it: its name, what its frozen model told, a partner's place outside the application. */
export interface ExchangingService {
  readonly name: string;
  readonly events?: ServiceEvents;
  readonly http?: ServiceRoutes;
  readonly partial?: PartialRun;
  readonly partner?: Partnership;
}

export interface ApplicationExchanges {
  /** Every service, in its order, its partners after; `measured` when a frozen model told its events. */
  readonly services: readonly {
    readonly name: string;
    readonly measured: boolean;
    readonly emits: number;
    readonly receives: number;
    readonly front?: true;
    readonly partial?: PartialRun;
    /** Its infra gives no address of the application: its tests' calls to it were not recorded. */
    readonly unrecordedCalls?: true;
    readonly partner?: Partnership;
  }[];
  readonly edges: readonly CrossServiceEdge[];
  readonly loose: readonly LooseEvent[];
  /** Absent from an older map's data: no event came from outside then. */
  readonly incoming?: readonly IncomingEvents[];
  /** What the services call of each other over HTTP, route by route; absent where no model tells routes. */
  readonly http?: ApplicationHttp;
}

/** The part of a frozen model the exchanges read. */
interface EventsGlimpse {
  readonly emittedEvents?: readonly unknown[];
  readonly fedEvents?: readonly { readonly id?: unknown; readonly scenarios?: unknown }[];
  readonly events?: readonly { readonly id?: unknown; readonly scenarios?: unknown; readonly producer?: unknown }[];
}

/** A service's events, read from its frozen model; none when the model is missing or tells none. */
export function serviceEventsOf(name: string, model: unknown): ServiceEvents | undefined {
  if (typeof model !== 'object' || model === null) return undefined;
  const glimpse = model as EventsGlimpse;
  const emitted = (glimpse.emittedEvents ?? []).filter((id): id is string => typeof id === 'string');
  const received = (glimpse.events ?? []).flatMap((event) =>
    typeof event.id === 'string'
      ? [{ id: event.id, scenarios: typeof event.scenarios === 'number' ? event.scenarios : 0, ...(typeof event.producer === 'string' && event.producer !== '' ? { producer: event.producer } : {}) }]
      : [],
  );
  const fed = (glimpse.fedEvents ?? []).flatMap((event) =>
    typeof event.id === 'string' && !received.some((declared) => declared.id === event.id)
      ? [{ id: event.id, scenarios: typeof event.scenarios === 'number' ? event.scenarios : 0 }]
      : [],
  );
  return { name, emitted, received: [...received, ...fed] };
}

function partialOf(service: ExchangingService): { partial?: PartialRun } {
  return service.partial === undefined ? {} : { partial: service.partial };
}

/** A service whose only run kept played part of its suite: the map draws what that part did. */
export interface PartialRun {
  readonly played: number;
  readonly total: number;
}

/** What a service's frozen model gives the application's map: its events and its routes, each absent when untold. */
export interface ServiceExchanges {
  readonly events?: ServiceEvents;
  readonly http?: ServiceRoutes;
}

export function serviceExchangesOf(name: string, model: unknown, declaredRoutes?: readonly HttpRoute[]): ServiceExchanges {
  const events = serviceEventsOf(name, model);
  const http = serviceRoutesOf(model, declaredRoutes);
  return { ...(events === undefined ? {} : { events }), ...(http === undefined ? {} : { http }) };
}

/**
 * The application's map, from its services' events: the join on the event's id, each service named as the
 * server lists it — not as its model was frozen, which an older model may lack. An event emitted that no service of
 * the application receives is loose: a question, not an error — its receiver may live outside the application.
 */
export function exchangesOf(services: readonly ExchangingService[]): ApplicationExchanges {
  const measured = services.flatMap(({ name, events }) => (events === undefined ? [] : [{ name, emitted: events.emitted, received: events.received }]));
  const partners = new Set(services.flatMap((service) => (service.partner === undefined ? [] : [service.name])));
  // Two partners exchanging is their own applications' business, not this one's.
  const edges = linkReports(measured.map((service) => ({ project: service.name, emittedEvents: service.emitted, events: service.received }))).filter(
    (edge) => !(partners.has(edge.fromService) && partners.has(edge.toService)),
  );
  const loose = measured.flatMap((service) =>
    [...new Set(service.emitted)].filter((eventId) => !edges.some((edge) => edge.fromService === service.name && edge.eventId === eventId)).map((eventId) => ({ eventId, fromService: service.name })),
  );
  return {
    services: services.map((service) => ({
      name: service.name,
      measured: service.events !== undefined,
      emits: new Set(service.events?.emitted ?? []).size,
      receives: service.events?.received.length ?? 0,
      ...(service.http?.front === true ? { front: true as const } : {}),
      ...partialOf(service),
      ...(service.http?.unmeasured?.cause === 'unrecordedCalls' ? { unrecordedCalls: true as const } : {}),
      ...(service.partner !== undefined ? { partner: service.partner } : {}),
    })),
    edges,
    loose,
    incoming: incomingOf(measured, edges, services.map((service) => service.name)),
    ...(services.some((service) => service.http !== undefined) ? { http: httpLinksOf(services, edges) } : {}),
  };
}

function incomingOf(
  services: readonly { readonly name: string; readonly received: ServiceEvents['received'] }[],
  edges: readonly CrossServiceEdge[],
  names: readonly string[],
): IncomingEvents[] {
  const grouped = new Map<string, IncomingEvents>();
  for (const service of services) {
    for (const event of service.received) {
      if (edges.some((edge) => edge.toService === service.name && edge.eventId === event.id)) continue;
      const producer = event.producer === undefined ? undefined : declaredEmitterOf(event.producer, names);
      const key = `${service.name}\u0000${producer ?? ''}`;
      const known = grouped.get(key);
      if (known?.eventIds.includes(event.id) === true) continue;
      grouped.set(key, { toService: service.name, ...(producer === undefined ? {} : { producer }), eventIds: [...(known?.eventIds ?? []), event.id] });
    }
  }
  return [...grouped.values()];
}

/**
 * The service a declared emitter names: its own name, or the only one whose name without its npm scope it is, the lib
 * naming the file `semantics/messages/<emitter>.ts` after it. Kept as written when none or several match.
 */
function declaredEmitterOf(producer: string, names: readonly string[]): string {
  if (names.includes(producer)) return producer;
  const matching = names.filter((name) => unscopedName(name) === producer);
  return matching.length === 1 ? matching[0]! : producer;
}

/**
 * Projects that exchange events, or call each other, while no application holds them all: grouping them is
 * offered — every project of the chain at once, inventory → orders → storefront, not one pair after another.
 */
export interface GroupingHint {
  /** The projects of the chain, by their paths, in their order. */
  readonly projects: readonly string[];
  /** Those to tick: the ones of no application that no other project is named like. */
  readonly ticked: readonly string[];
  /** The events that link them, in the order met. */
  readonly events: readonly string[];
  /** The routes one calls of another, `GET /orders/:orderId`, in the order met. */
  readonly routes: readonly string[];
  /** The one application the chain already reaches, which the others would join; none when it reaches none or several. */
  readonly application?: string;
}

/** A project as the hint reads it: two of one name, a clone and its repository, are two projects. */
export interface HintedProject {
  readonly path: string;
  readonly name: string;
  readonly application?: string;
  readonly events?: ServiceEvents;
  readonly http?: ServiceRoutes;
}

export interface HintScope {
  /** On a project's page, the path of that project: a chain it is not on would be noise. */
  readonly involving?: string;
  /** The groupings the user refused, by the paths of their projects: a chain within one is not offered again. */
  readonly refused?: readonly (readonly string[])[];
}

/** What links two projects for the hint: events one emits and the other receives, or routes one calls of the other. */
interface ProjectLink {
  readonly fromService: string;
  readonly toService: string;
  readonly events: readonly string[];
  readonly routes: readonly string[];
}

/**
 * The first chain of linked projects that crosses an application's border or lies outside any: one hint at a time,
 * the rail is no list of chores. Two projects each of an application of their own are not linked here — each chose
 * its own. A chain that grew past a refusal is offered again, for what it gained. A chain that would only bring in
 * copies of the application's own projects is not offered: there is nothing to tick.
 */
export function groupingHintOf(projects: readonly HintedProject[], { involving, refused = [] }: HintScope = {}): GroupingHint | undefined {
  const applicationOf = new Map(projects.map((project) => [project.path, project.application]));
  const links = linksOf(projects, applicationOf);
  const starts = links.filter((link) => involving === undefined || link.fromService === involving || link.toService === involving);
  for (const start of starts) {
    const chain = chainFrom(start, links, applicationOf);
    if (refused.some((grouping) => [...chain].every((projectPath) => grouping.includes(projectPath)))) continue;
    const hint = hintOver(chain, links, projects);
    if (!copiesOnly(hint, projects)) return hint;
  }
  return undefined;
}

/**
 * The events and calls between projects, one end at least in no application. A call counts only toward a project of
 * none: serving what others call makes it one of theirs, while calling an application's routes is what its copies,
 * examples and benches do too. A call made only of generic routes proves nothing.
 */
function linksOf(projects: readonly HintedProject[], applicationOf: ReadonlyMap<string, string | undefined>): ProjectLink[] {
  const exchanges = exchangesOf(
    projects.map((project) => ({ name: project.path, ...(project.events !== undefined ? { events: project.events } : {}), ...(project.http !== undefined ? { http: project.http } : {}) })),
  );
  const outsideAny = (projectPath: string): boolean => applicationOf.get(projectPath) === undefined;
  const byEvents = exchanges.edges
    .filter((edge) => outsideAny(edge.fromService) || outsideAny(edge.toService))
    .map((edge) => ({ fromService: edge.fromService, toService: edge.toService, events: [edge.eventId], routes: [] }));
  const byCalls = (exchanges.http?.links ?? [])
    .filter((link) => !link.suspect && outsideAny(link.toService))
    .map((link) => ({ fromService: link.fromService, toService: link.toService, events: [], routes: link.routes.map((route) => `${route.method} ${route.path}`) }));
  return [...byEvents, ...byCalls];
}

/** Every project the chain would bring in is named like one already in the application it reaches: copies, not services. */
function copiesOnly(hint: GroupingHint, projects: readonly HintedProject[]): boolean {
  if (hint.application === undefined) return false;
  const insiders = new Set(projects.filter((project) => project.application === hint.application).map((project) => project.name));
  return projects.filter((project) => hint.projects.includes(project.path) && project.application === undefined).every((project) => insiders.has(project.name));
}

function chainFrom(start: ProjectLink, links: readonly ProjectLink[], applicationOf: ReadonlyMap<string, string | undefined>): Set<string> {
  const chain = new Set([start.fromService, start.toService]);
  for (let grown = true; grown; ) {
    grown = false;
    for (const link of links) {
      if (chain.has(link.fromService) === chain.has(link.toService)) continue;
      // A project of an application closes the chain on that side: its own partners are its application's business.
      const inside = chain.has(link.fromService) ? link.fromService : link.toService;
      if (applicationOf.get(inside) !== undefined) continue;
      chain.add(link.fromService);
      chain.add(link.toService);
      grown = true;
    }
  }
  return chain;
}

function hintOver(chain: ReadonlySet<string>, links: readonly ProjectLink[], projects: readonly HintedProject[]): GroupingHint {
  const members = projects.filter((project) => chain.has(project.path));
  const applications = [...new Set(members.flatMap((project) => project.application ?? []))];
  const namesakes = (project: HintedProject): boolean => projects.some((other) => other.path !== project.path && other.name === project.name);
  const within = links.filter((link) => chain.has(link.fromService) && chain.has(link.toService));
  return {
    projects: members.map((project) => project.path),
    ticked: members.filter((project) => project.application === undefined && !namesakes(project)).map((project) => project.path),
    events: [...new Set(within.flatMap((link) => link.events))],
    routes: [...new Set(within.flatMap((link) => link.routes))],
    ...(applications.length === 1 ? { application: applications[0]! } : {}),
  };
}
