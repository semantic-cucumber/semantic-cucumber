import type { ApplicationExchanges } from './application-exchanges';
import { downstreamChains, relaysOf, type CrossServiceEdge, type EdgeChain, type Relays } from '../../facts/project/cross-service';
import type { ExpectedRoute } from './http-links';
import { startingActorsOf, type StartedBy } from '../../scenario-start';

/** What the Box view reads of a scenario of a frozen model. */
export interface ScenarioGlimpse {
  readonly scenario: string;
  readonly key: string;
  readonly feature: string;
  readonly line: number;
  readonly events?: readonly string[];
  readonly emittedEvents?: readonly string[];
  readonly startedBy?: StartedBy;
}

/** A service of the application as the Box view reads it: its listed name and its frozen model's scenarios. */
export interface CrossingService {
  readonly name: string;
  readonly scenarios: readonly ScenarioGlimpse[];
  /** Each scenario's status at the last run, by its key. */
  readonly statusOf: (key: string) => string | undefined;
  /** The kind of each actor its model declares (`human`, `webhook`…). */
  readonly actorKinds?: Readonly<Record<string, string>>;
}

/** A scenario where a chain of the application's services starts. */
export interface CrossingScenario {
  readonly service: string;
  /** Where the report finds it: `feature:line`. */
  readonly address: string;
  readonly title: string;
  readonly status?: string;
  /** Who plays it: what starts the chain, drawn left of its service. */
  readonly actor?: { readonly name: string; readonly kind?: string };
  /**
   * Without an actor, the event it receives: what starts it; `outside` when no service of the map sends it there,
   * `push` when its service is a front, which receives by push only.
   */
  readonly received?: { readonly event: string; readonly outside: boolean; readonly push?: true };
}

/** One arrow of a chain: an event from a service to another. */
export interface ChainHop {
  readonly fromService: string;
  readonly toService: string;
  readonly eventId: string;
}

/** An arrow of a chain, by its index in `hops`, and the arrows its receiver takes on receiving it: the relays, as run. */
export interface HopBranch {
  readonly hop: number;
  readonly onward: readonly HopBranch[];
}

/** A service a chain reaches, and the services it passes the chain on to: a broadcast has several. */
export interface ChainBranch {
  readonly service: string;
  readonly onward: readonly ChainBranch[];
  /** A service already on the way to it: the chain loops back, and is not followed further. */
  readonly cycle?: true;
}

/** A chain of the application's services, started by an event, and the scenarios that start it. */
export interface CrossingChain {
  /** The event that starts the chain. */
  readonly eventId: string;
  /** The emitter first, then every service the chain goes through, in its order. */
  readonly route: readonly string[];
  /** Every event along the chain, the first one first: an arrow of the map leads to the chains it is on. */
  readonly events: readonly string[];
  /** Every arrow the chain takes, in its order: what the map draws as the chain's path. */
  readonly hops: readonly ChainHop[];
  /**
   * Which arrow leads to which: a service that receives two events may pass on only one of them, so the arrows that
   * share a service are no path. What lights the way to a clicked arrow, and nothing beside it.
   */
  readonly tree: readonly HopBranch[];
  /** The emitter and who it reaches, as a tree: a list of services would turn a broadcast into a sequence. */
  readonly shape: ChainBranch;
  /** No service of the application is tested receiving the event. */
  readonly loose: boolean;
  readonly scenarios: readonly CrossingScenario[];
}

/** How far a chain is followed past its first receiver, as the report's Box follows it. */
const CHAIN_DEPTH = 4;

/**
 * The chains that cross the application's services, each with the scenarios where it starts: those that
 * emit an event another service receives while receiving none from another — the Box of such a scenario draws the
 * whole chain, so the scenarios further along it would only show it again. An event nobody receives keeps every
 * scenario that emits it: it is in no chain, and it is the map's question. The chains follow the map, left to right.
 */
export function crossingChainsOf(services: readonly CrossingService[], exchanges: ApplicationExchanges, columns: ReadonlyMap<string, number>): CrossingChain[] {
  const { edges } = exchanges;
  const fronts = new Set(exchanges.services.filter((service) => service.front === true).map((service) => service.name));
  const relays = relaysOf(services);
  const starts = [...new Map(edges.map((edge) => [`${edge.fromService}\u0000${edge.eventId}`, edge])).values()].sort(
    (left, right) => (columns.get(left.fromService) ?? 0) - (columns.get(right.fromService) ?? 0),
  );
  const chains = starts.map((start) => {
    const emitter = services.find((service) => service.name === start.fromService);
    const fedByAnother = (scenario: ScenarioGlimpse): boolean =>
      (scenario.events ?? []).some((id) => edges.some((edge) => edge.toService === start.fromService && edge.eventId === id));
    const scenarios = (emitter?.scenarios ?? []).filter((scenario) => scenario.emittedEvents?.includes(start.eventId) === true && !fedByAnother(scenario));
    return { ...chainFrom(start.fromService, start.eventId, edges, relays), loose: false, scenarios: scenarios.map((scenario) => entryOf(emitter!, scenario, edges, fronts)) };
  });
  const loose = exchanges.loose.map((event) => {
    const emitter = services.find((service) => service.name === event.fromService);
    const scenarios = (emitter?.scenarios ?? []).filter((scenario) => scenario.emittedEvents?.includes(event.eventId) === true);
    return { eventId: event.eventId, route: [event.fromService], events: [event.eventId], hops: [], tree: [], shape: { service: event.fromService, onward: [] }, loose: true, scenarios: scenarios.map((scenario) => entryOf(emitter!, scenario, edges, fronts)) };
  });
  return [...chains, ...loose].filter((chain) => chain.scenarios.length > 0);
}

/** The services and events a chain goes through: the event's receivers, then on by what they emit on receiving it. */
function chainFrom(emitter: string, eventId: string, edges: readonly CrossServiceEdge[], relays: Relays): Pick<CrossingChain, 'eventId' | 'route' | 'events' | 'hops' | 'tree' | 'shape'> {
  const route = [emitter];
  const events = [eventId];
  const hops: ChainHop[] = [];
  const visit = (chain: EdgeChain): void => {
    const { fromService, toService, eventId: hopEvent } = chain.edge;
    if (!route.includes(toService)) route.push(toService);
    if (!events.includes(hopEvent)) events.push(hopEvent);
    if (!hops.some((hop) => hop.fromService === fromService && hop.toService === toService && hop.eventId === hopEvent)) hops.push({ fromService, toService, eventId: hopEvent });
    chain.onward.forEach(visit);
  };
  const starts = edges
    .filter((candidate) => candidate.fromService === emitter && candidate.eventId === eventId)
    .map((edge): EdgeChain => ({ edge, onward: downstreamChains(edges, edge, relays, CHAIN_DEPTH) }));
  starts.forEach(visit);
  const indexOf = (edge: CrossServiceEdge): number => hops.findIndex((hop) => hop.fromService === edge.fromService && hop.toService === edge.toService && hop.eventId === edge.eventId);
  const treeOf = (chains: readonly EdgeChain[]): HopBranch[] => {
    const byHop = new Map<number, EdgeChain[]>();
    for (const chain of chains) byHop.set(indexOf(chain.edge), [...(byHop.get(indexOf(chain.edge)) ?? []), chain]);
    return [...byHop].map(([hop, same]) => ({ hop, onward: treeOf(same.flatMap((chain) => chain.onward)) }));
  };
  return { eventId, route, events, hops, tree: treeOf(starts), shape: { service: emitter, onward: branchesOf(starts, [emitter]) } };
}

function branchesOf(chains: readonly EdgeChain[], way: readonly string[]): ChainBranch[] {
  const reaching = new Map<string, EdgeChain[]>();
  for (const chain of chains) reaching.set(chain.edge.toService, [...(reaching.get(chain.edge.toService) ?? []), chain]);
  return [...reaching].map(([service, own]): ChainBranch =>
    way.includes(service) ? { service, onward: [], cycle: true } : { service, onward: branchesOf(own.flatMap((chain) => chain.onward), [...way, service]) },
  );
}

/** A chain on one line: `A → B → C` in sequence, `A → {B, C → D}` where A broadcasts and C passes it on. */
export function compactChain(branch: ChainBranch, nameOf: (service: string) => string): string {
  const own = branch.cycle === true ? `${nameOf(branch.service)} ↺` : nameOf(branch.service);
  if (branch.onward.length === 0) return own;
  const next = branch.onward.map((child) => compactChain(child, nameOf));
  return `${own} → ${next.length === 1 ? next[0] : `{${next.join(', ')}}`}`;
}

/**
 * For each HTTP arrow of the map, the scenarios of its caller that made its calls during the run, in their
 * suite's order: what a click on the arrow lists. None for a caller the application does not serve, or before a run.
 */
export function callScenariosOf(
  services: readonly CrossingService[],
  calls: readonly { readonly fromService: string; readonly routes: readonly ExpectedRoute[] }[],
  edges: readonly CrossServiceEdge[] = [],
): CallScenario[][] {
  return calls.map((call) => {
    const caller = services.find((service) => service.name === call.fromService);
    const routesOf = (key: string): string[] => call.routes.filter((route) => route.calls?.scenarios.includes(key) === true).map((route) => `${route.method} ${route.path}`);
    return caller === undefined
      ? []
      : caller.scenarios.flatMap((scenario) => {
          const routes = routesOf(scenario.key);
          return routes.length === 0 ? [] : [{ ...entryOf(caller, scenario, edges), routes }];
        });
  });
}

/** A scenario behind an HTTP arrow, with the routes of the arrow it called: the flow it takes, not the arrow's whole. */
export interface CallScenario extends CrossingScenario {
  readonly routes: readonly string[];
}

function entryOf(service: CrossingService, scenario: ScenarioGlimpse, edges: readonly CrossServiceEdge[], fronts: ReadonlySet<string> = new Set()): CrossingScenario {
  const status = service.statusOf(scenario.key);
  const actor = startingActorsOf(scenario)[0];
  const kind = actor === undefined ? undefined : service.actorKinds?.[actor];
  return {
    service: service.name,
    address: `${scenario.feature}:${scenario.line}`,
    title: scenario.scenario,
    ...(status !== undefined ? { status } : {}),
    ...(actor !== undefined ? { actor: { name: actor, ...(kind !== undefined ? { kind } : {}) } } : triggerOf(service.name, scenario, edges, fronts.has(service.name))),
  };
}

/** A scenario no actor plays is started by the event it receives, if any: a When left unmigrated says nothing. */
function triggerOf(service: string, scenario: ScenarioGlimpse, edges: readonly CrossServiceEdge[], push: boolean): { received?: CrossingScenario['received'] } {
  const event = scenario.events?.[0];
  if (event === undefined) return {};
  return { received: { event, outside: !edges.some((edge) => edge.toService === service && edge.eventId === event), ...(push ? { push: true as const } : {}) } };
}
