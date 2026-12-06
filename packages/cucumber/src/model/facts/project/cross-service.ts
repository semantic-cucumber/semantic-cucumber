/**
 * Cross-service join: links one service's output to another's input. The key is declared, never guessed: the
 * event `id` (the wire `type`), never the environment-prefixed topic nor a downstream message name — joining on
 * transport text would bring back the fragility 004 removes.
 */

export interface LinkableService {
  /** Null when unknown. */
  readonly project: string | null;
  /** A bus event's `id`, or a push's wire name (subject). */
  readonly emittedEvents: readonly string[];
  readonly events: readonly { readonly id: string; readonly scenarios: number }[];
}

/** Producer to consumer; `toScenarios` is the depth available downstream. */
export interface CrossServiceEdge {
  readonly eventId: string;
  readonly fromService: string;
  readonly toService: string;
  readonly toScenarios: number;
}

/**
 * Measured, not declared. A bus event carries its `id` in the payload's `type` (009 envelope); a push's `type` is
 * overwritten by the transport (socket.io sets "data"), so its identity is the observable's subject, equal to the
 * `topic` the receiver declares. `emittedFrom` is injected because only the caller knows the systems' families.
 */
export function emittedEventIds(
  effects: readonly { readonly system: string; readonly samples: readonly string[] }[],
  emittedFrom: (effect: { readonly system: string; readonly samples: readonly string[] }) => readonly string[],
): string[] {
  const ids = new Set<string>();
  for (const effect of effects) for (const id of emittedFrom(effect)) ids.add(id);
  return [...ids];
}

/** Only a root `type` counts (the envelope carries the id, not the payload); better no edge than one on a guessed id. */
export function typeFieldOf(sample: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(sample);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const type = (parsed as { type?: unknown }).type;
  return typeof type === 'string' && type.length > 0 ? type : undefined;
}

function serviceName(service: LinkableService): string | undefined {
  return service.project === null || service.project.length === 0 ? undefined : service.project;
}

/** Never an edge from a service to itself; a service without a name is neither source nor target. */
export function linkReports(services: readonly LinkableService[]): CrossServiceEdge[] {
  const edges: CrossServiceEdge[] = [];

  for (const producer of services) {
    const from = serviceName(producer);
    if (from === undefined) continue;

    for (const eventId of producer.emittedEvents) {
      for (const consumer of services) {
        const to = serviceName(consumer);
        if (to === undefined || to === from) continue;

        // A push has no id on the wire: its identity is the event name the receiver declares as its input id, so a
        // homonymous bus event from an upstream service cannot create a phantom shortcut.
        const received = consumer.events.find((event) => event.id === eventId);
        if (received === undefined) continue;

        edges.push({ eventId, fromService: from, toService: to, toScenarios: received.scenarios });
      }
    }
  }

  return edges;
}

/**
 * Internal state (database, cache) is excluded by its key, or its rows leak as a phantom column. A `ui` state is
 * not internal: it is the front's visible reaction, like a back's push. Correlating by system name would fail for a
 * push (`push:client` vs `push:client:stockLevelsUpdated`); a `ui` state correlates by its stable key.
 */
export function reactionEffectsForScenario(
  effects: readonly { readonly family: string; readonly label: string; readonly system: string }[],
  stateChanges: readonly {
    readonly key?: string;
    readonly family?: string;
    readonly label?: string;
    readonly system?: string;
  }[],
  observed: readonly { readonly system: string; readonly samples: readonly string[] }[],
): { family: string; label: string; system: string; samples: string[] }[] {
  const internal = new Set(
    stateChanges
      .filter((change) => change.family !== 'ui')
      .map((change) => change.key)
      .filter((key): key is string => key !== undefined),
  );
  const samples = observed.filter((effect) => !internal.has(effect.system)).flatMap((effect) => [...effect.samples]);
  const outbound = effects.map((effect) => ({
    family: effect.family,
    label: effect.label,
    system: effect.system,
    samples,
  }));
  const ui = stateChanges
    .filter((change) => change.family === 'ui' && typeof change.key === 'string')
    .map((change) => ({
      family: 'ui',
      label: change.label ?? change.system ?? (change.key as string),
      system: change.system ?? (change.key as string),
      samples: observed.filter((effect) => effect.system === change.key).flatMap((effect) => [...effect.samples]),
    }));
  return [...outbound, ...ui];
}

/**
 * Read from the consumer's run, never the producer's emission: the two ends come from two suites and may carry
 * different fixtures, and showing them as identical would hide the contract drift one wants to see.
 */
export function receivedPayloadFor(
  received: readonly { readonly id: string; readonly samples: readonly string[] }[],
  eventId: string,
): string[] {
  const samples = new Set<string>();
  for (const event of received) if (event.id === eventId) for (const sample of event.samples) samples.add(sample);
  return [...samples];
}

/**
 * What a producer published of an event, from its own run: the first message whose envelope names the event,
 * or for a push, the first one its subject names. Never the consumer's fixture: the two ends come from two suites.
 */
export function publishedPayloadFor(
  observed: readonly { readonly system: string; readonly samples: readonly string[] }[],
  eventId: string,
  isPush: (system: string) => boolean,
): string | undefined {
  for (const effect of observed) {
    if (isPush(effect.system) && effect.system.endsWith(`:${eventId}`)) return effect.samples[0];
    const named = effect.samples.find((sample) => typeFieldOf(sample) === eventId);
    if (named !== undefined) return named;
  }
  return undefined;
}

/** `onward` carries the next hops, so the whole chain (`inventory → orders → storefront`) draws on one screen. */
export interface EdgeChain {
  readonly edge: CrossServiceEdge;
  readonly onward: readonly EdgeChain[];
}

/** What a service's scenarios that receive an event emit in turn: the only hops a chain takes past that service. */
export type Relays = (service: string, receivedEventId: string) => readonly string[];

/** A service as the relays read it: its name and its scenarios' received and emitted events. */
export interface RelayingService {
  readonly name: string;
  readonly scenarios: readonly { readonly events?: readonly string[]; readonly emittedEvents?: readonly string[] }[];
}

export function relaysOf(services: readonly RelayingService[]): Relays {
  return (service, receivedEventId) => {
    const scenarios = services.find((candidate) => candidate.name === service)?.scenarios ?? [];
    const receiving = scenarios.filter((scenario) => (scenario.events ?? []).includes(receivedEventId));
    return [...new Set(receiving.flatMap((scenario) => scenario.emittedEvents ?? []))];
  };
}

/**
 * The chains an edge leads to, hop by hop up to `maxDepth`: past each consumer, only by what its scenarios receiving
 * the event emit. `seen` keeps the chain a path: no hop back to a service already on it.
 */
export function downstreamChains(
  edges: readonly CrossServiceEdge[],
  received: CrossServiceEdge,
  relays: Relays,
  maxDepth: number,
  seen: readonly string[] = [],
): EdgeChain[] {
  const walk = (arrived: CrossServiceEdge, depth: number, visited: ReadonlySet<string>): EdgeChain[] => {
    if (depth <= 0) return [];
    const onPath = new Set(visited).add(arrived.toService);
    const relayed = relays(arrived.toService, arrived.eventId);
    return edges
      .filter((edge) => edge.fromService === arrived.toService && relayed.includes(edge.eventId) && !onPath.has(edge.toService))
      .map((edge) => ({ edge, onward: walk(edge, depth - 1, onPath) }));
  };

  return walk(received, maxDepth, new Set([...seen, received.fromService]));
}

export function edgesFrom(
  edges: readonly CrossServiceEdge[],
  fromService: string,
  eventId: string,
): CrossServiceEdge[] {
  return edges.filter((edge) => edge.fromService === fromService && edge.eventId === eventId);
}

/**
 * A cross-service link seen from one service. `fromIndex`/`toIndex` are the services in loading order, for
 * navigating to `/service/<index>`; the edges come from `linkReports`, joined on the declared/observed `id`.
 */
export interface CrossServiceLink {
  readonly eventId: string;
  readonly fromService: string;
  readonly toService: string;
  readonly fromIndex: number;
  readonly toIndex: number;
  /** How many of the consumer's scenarios receive the event: its band sums what they do. */
  readonly toScenarios?: number;
  /** The consumer's reactions to the event, extending the chain one hop in the producer's box. */
  readonly toEffects?: readonly {
    readonly family: string;
    readonly label: string;
    readonly samples?: readonly string[];
    /** The receiving scenarios during which the run saw it. */
    readonly observedIn?: readonly string[];
    /** The receiving scenarios that check it does not happen. */
    readonly checkedAbsentIn?: readonly string[];
  }[];
  /**
   * What the consumer really received, read from its own run rather than the producer's emission: two suites, two
   * possible fixtures, and that difference is what reveals a contract drift between services.
   */
  readonly toReceived?: readonly string[];
  /** The next hops the consumer relays (recursively), so the whole chain draws at once; empty at the last link. */
  readonly onward?: readonly CrossServiceLink[];
}
