import type { ApplicationExchanges } from './application-exchanges';
import { downstreamChains, publishedPayloadFor, reactionEffectsForScenario, relaysOf, receivedPayloadFor, type CrossServiceEdge, type EdgeChain } from '../../facts/project/cross-service';
import type { ReportModel } from '../project/model';
import { isPushOf, publishedEffectsOf } from '../../facts/project/published-effects';
import type { CrossServiceLink } from '../../facts/project/cross-service';
import { scenariosWithOneActOf } from '../project/migration/scenarios-of-one-act';
import { measuredEffectsOf } from '../../facts/run/measured-effects';

/** How deep a producer's Box follows the chain past its consumer: inventory → orders → storefront and a little beyond. */
const CHAIN_DEPTH = 4;

type ReactionEffect = NonNullable<CrossServiceLink['toEffects']>[number];

/**
 * The links of one service's report: the edges that touch it, each knowing where the other end is among the
 * loaded models, what that consumer does with the event and what it received. The `report` command with several
 * models and the server's application Box read the same links.
 */
export function crossLinksFor(models: readonly ReportModel[], edges: readonly CrossServiceEdge[], serviceName: string): CrossServiceLink[] {
  const names = models.map((model) => model.project ?? 'service');
  const relays = relaysOf(models.map((model, index) => ({ name: names[index]!, scenarios: scenariosWithOneActOf(model) })));
  const toLink = (edge: CrossServiceEdge): CrossServiceLink => {
    const toIndex = names.indexOf(edge.toService);
    const consumer = models[toIndex];
    return {
      eventId: edge.eventId,
      fromService: edge.fromService,
      toService: edge.toService,
      fromIndex: names.indexOf(edge.fromService),
      toIndex,
      toScenarios: edge.toScenarios,
      toEffects: consumer === undefined ? [] : reactionEffects(consumer, edge.eventId),
      toReceived: consumer === undefined ? [] : receivedPayload(consumer, edge.eventId),
    };
  };
  const chainToLink = (chain: EdgeChain): CrossServiceLink => ({ ...toLink(chain.edge), onward: chain.onward.map(chainToLink) });
  return edges
    .filter((edge) => edge.fromService === serviceName || edge.toService === serviceName)
    .map((edge) =>
      // Downstream, the chain unfolds past the consumer, never back to this service; upstream, the screen looks ahead.
      edge.fromService === serviceName ? { ...toLink(edge), onward: downstreamChains(edges, edge, relays, CHAIN_DEPTH).map(chainToLink) } : toLink(edge),
    );
}

/** What each arrow of an application's map carried: the producer's message at its run, the consumer's at its own. */
export function arrowPayloadsFor(
  models: readonly ReportModel[],
  exchanges: ApplicationExchanges,
): { fromService: string; toService?: string; eventId: string; published?: string; received?: string; receivers: number }[] {
  const named = (name: string): ReportModel | undefined => models.find((model) => model.project === name);
  const published = (service: string, eventId: string): { published?: string } => {
    const producer = named(service);
    const sample = producer === undefined ? undefined : publishedPayloadFor(publishedEffectsOf(producer), eventId, isPushOf(producer));
    return sample === undefined ? {} : { published: sample };
  };
  return [
    ...exchanges.edges.map((edge) => {
      const consumer = named(edge.toService);
      const [received] = consumer === undefined ? [] : receivedPayload(consumer, edge.eventId);
      return { fromService: edge.fromService, toService: edge.toService, eventId: edge.eventId, ...published(edge.fromService, edge.eventId), ...(received === undefined ? {} : { received }), receivers: edge.toScenarios };
    }),
    ...exchanges.loose.map((event) => ({ fromService: event.fromService, eventId: event.eventId, ...published(event.fromService, event.eventId), receivers: 0 })),
  ];
}

/**
 * What the consumer does with an event: the effects its receiving scenarios observed, once each, the internal state
 * left out. That is what carries the chain one step further in the producer's Box. Each says in which scenarios the
 * run saw it and which ones check it does not happen: without isolation, seen is not produced by.
 */
export function reactionEffects(consumer: ReportModel, eventId: string): ReactionEffect[] {
  const byScenario = consumer.execution?.byScenario ?? {};
  const receiving = scenariosWithOneActOf(consumer).filter((scenario) => (scenario.events ?? []).includes(eventId));
  const effects = new Map<string, { family: string; label: string; system: string; samples: readonly string[] }>();
  for (const scenario of receiving) {
    for (const effect of reactionEffectsForScenario(scenario.effects, scenario.stateChanges ?? [], byScenario[scenario.key]?.observedEffects ?? [])) {
      const key = `${effect.family}:${effect.label}`;
      if (!effects.has(key)) effects.set(key, effect);
    }
  }
  // Seen whether a phrase checks it or not: the run saw it happen during the scenario.
  const seenDuring = (scenario: ReportModel['scenarios'][number], system: string): boolean =>
    measuredEffectsOf(byScenario[scenario.key]).some((observed) => keyMatch(observed.system, system));
  return [...effects.values()].map(({ family, label, system, samples }) => ({
    family,
    label,
    samples,
    observedIn: receiving.filter((scenario) => seenDuring(scenario, system)).map((scenario) => scenario.scenario),
    checkedAbsentIn: receiving.filter((scenario) => (scenario.absences ?? []).some((absence) => keyMatch(absence.system, system))).map((scenario) => scenario.scenario),
  }));
}

/**
 * What the consumer received of the event, from its own run: two suites, two fixtures, and the difference between
 * them is the contract drift worth seeing — never an echo of the producer's payload.
 */
function receivedPayload(consumer: ReportModel, eventId: string): string[] {
  const byScenario = consumer.execution?.byScenario ?? {};
  return receivedPayloadFor(
    scenariosWithOneActOf(consumer).flatMap((scenario) => byScenario[scenario.key]?.receivedEvents ?? []),
    eventId,
  );
}

/** Two canonical keys match when equal or one prefixes the other by `:` (`inventory:reservations` ↔ `inventory:reservations:reserveStock`). */
export function keyMatch(left: string, right: string): boolean {
  return left === right || left.startsWith(`${right}:`) || right.startsWith(`${left}:`);
}
