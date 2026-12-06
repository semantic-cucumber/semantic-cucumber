import { listed, catalogText, type Listed, type ViewText, type CatalogText } from '../../../../../../../../support/view-text';
import { capitalizeFirst } from '../../../../../../../../support/text/capitalize-first';
import type { SceneScreen } from './box-scene-screen';
import { strippedScenarioName, type BoxSample } from './box-stage';
import type { HeadScenario } from './scenario-head';

export interface CrossLinkReading {
  readonly eventId: string;
  readonly fromService: string;
  readonly fromIndex?: number;
  readonly toService: string;
  readonly toIndex?: number;
  readonly toScenarios?: number;
  readonly toReceived?: readonly string[];
  readonly toEffects?: readonly {
    readonly family: string;
    readonly label: string;
    readonly samples?: readonly string[];
    readonly observedIn?: readonly string[];
    readonly checkedAbsentIn?: readonly string[];
  }[];
  readonly onward?: readonly CrossLinkReading[];
}

export interface LanePayload {
  readonly system: string;
  readonly summary: CatalogText;
  readonly samples: readonly string[];
}

export interface DownstreamLane {
  readonly eventId: string;
  readonly toService: string;
  readonly toIndex?: number;
  readonly received?: readonly LanePayload[];
  readonly receivers: CatalogText;
  readonly reactions: readonly {
    readonly family: string;
    readonly label: string;
    readonly reaction: readonly CatalogText[];
    readonly tip: readonly string[];
    readonly neverSeen: boolean;
    /** Their system is the label the page words: `system` holds the raw label. */
    readonly payloads?: readonly LanePayload[];
  }[];
  readonly onward: readonly DownstreamLane[];
}

export interface UpstreamLane {
  readonly eventId: string;
  readonly fromService: string;
  readonly fromIndex?: number;
  readonly emitted?: readonly LanePayload[];
}

function emittedPayloadOf(observed: readonly BoxSample[], eventId: string): LanePayload[] | undefined {
  const carrying = observed.find((effect) =>
    (effect.samples ?? []).some((sample) => {
      try {
        return (JSON.parse(sample) as { type?: unknown }).type === eventId;
      } catch {
        return false;
      }
    }),
  );
  return carrying ? [{ system: eventId, summary: { key: 'box.messageOnWire' } as CatalogText, samples: carrying.samples ?? [] }] : undefined;
}

/**
 * Downstream, the consumer's input comes from its own run, not from the producer's emission: the two halves of the torn
 * sheet come from two tests and may differ, the contract drift worth seeing. Seen during a scenario, not produced by it:
 * without isolation the run cannot tell which handler wrote it.
 */
function downstreamLaneOf(link: CrossLinkReading): DownstreamLane {
  const total = link.toScenarios || 0;
  return {
    eventId: link.eventId,
    toService: link.toService,
    ...(link.toIndex !== undefined ? { toIndex: link.toIndex } : {}),
    ...(link.toReceived && link.toReceived.length ? { received: [{ system: link.eventId, summary: { key: 'box.messageReceived' } as CatalogText, samples: link.toReceived }] } : {}),
    receivers: (link.toScenarios ? { key: 'chain.receiversZoom', params: { count: link.toScenarios } } : { key: 'chain.useCaseZoom' }) as CatalogText,
    reactions: (link.toEffects ?? []).map((effect) => {
      const observedIn = effect.observedIn;
      const checkedAbsentIn = effect.checkedAbsentIn ?? [];
      const seen = observedIn?.length ?? 0;
      const said = (
        !observedIn
          ? total
            ? { key: 'chain.reactionOf', params: { count: total } }
            : { key: 'chain.reaction' }
          : seen === 0
            ? { key: 'chain.neverSeen', params: { count: total } }
            : seen === total
              ? { key: 'chain.seenInAll', params: { count: total } }
              : { key: 'chain.seenIn', params: { seen, total } }
      ) as CatalogText;
      const reaction: CatalogText[] = observedIn && checkedAbsentIn.length ? [said, { key: 'chain.checkedAbsent', params: { count: checkedAbsentIn.length } } as CatalogText] : [said];
      return {
        family: effect.family,
        label: effect.label,
        reaction,
        tip: observedIn ? [...observedIn.map((name) => `✓ ${name}`), ...checkedAbsentIn.map((name) => `∅ ${name}`)] : [],
        neverSeen: Boolean(observedIn && !observedIn.length),
        ...(effect.samples && effect.samples.length ? { payloads: [{ system: effect.label, summary: { key: 'box.messagePushed' } as CatalogText, samples: effect.samples }] } : {}),
      };
    }),
    onward: (link.onward ?? []).map(downstreamLaneOf),
  };
}

export function crossLanesOf(
  scenario: HeadScenario,
  observed: readonly BoxSample[],
  links: readonly CrossLinkReading[],
  project: string | undefined,
): { readonly upstream: readonly UpstreamLane[]; readonly downstream: readonly DownstreamLane[] } {
  const downstream = links.filter((link) => link.fromService === project && (scenario.emittedEvents ?? []).includes(link.eventId)).map(downstreamLaneOf);
  const upstream = links
    .filter((link) => link.toService === project && (scenario.events ?? []).includes(link.eventId))
    .map((link) => {
      const emitted = emittedPayloadOf(observed, link.eventId);
      return { eventId: link.eventId, fromService: link.fromService, ...(link.fromIndex !== undefined ? { fromIndex: link.fromIndex } : {}), ...(emitted ? { emitted } : {}) };
    });
  return { upstream, downstream };
}

function outputCountOf(scenario: HeadScenario): number {
  return (scenario.effects ?? []).length + (scenario.emittedEvents ?? []).length + (scenario.stateChanges ?? []).length;
}

export function zoomScenarioIndexOf(scenarios: readonly HeadScenario[]): number {
  let best = 0;
  for (let index = 1; index < scenarios.length; index++) {
    const candidate = scenarios[index];
    const leader = scenarios[best];
    if (candidate && leader && outputCountOf(candidate) > outputCountOf(leader)) best = index;
  }
  return best;
}

export interface DownstreamLaneShown {
  readonly input: { readonly event: string; readonly name: CatalogText; readonly sub: string; readonly payloads: readonly LanePayload[] | null; readonly payloadBadge: string | null };
  readonly service: { readonly name: string; readonly index: number | null; readonly event: string; readonly sub: CatalogText };
  readonly reactions: readonly {
    readonly family: string;
    readonly name: ViewText;
    readonly sub: Listed;
    readonly tip: string;
    readonly neverSeen: boolean;
    readonly payloads: readonly LanePayload[] | null;
    readonly payloadBadge: string | null;
  }[];
  readonly onward: readonly DownstreamLaneShown[];
}

export interface UpstreamLaneShown {
  readonly service: { readonly name: string; readonly sub: CatalogText; readonly index: number | null };
  readonly output: { readonly event: string; readonly name: CatalogText; readonly sub: string; readonly payloads: readonly LanePayload[] | null; readonly payloadBadge: string | null };
}

/** What the lanes towards the other services show, and the buttons that unfold them. */
export interface LanesScreen {
  readonly downstream: readonly DownstreamLaneShown[];
  readonly upstream: readonly UpstreamLaneShown[];
  readonly reveal: { readonly down: CatalogText | null; readonly up: CatalogText | null };
}

/** What the zoom into another service shows: its bar, then the scene of the scenario chosen. */
export interface ZoomScreen {
  readonly crumb: { readonly project: string; readonly service: string };
  readonly chooser: { readonly label: CatalogText; readonly options: readonly { readonly label: CatalogText; readonly best: boolean; readonly on: boolean }[]; readonly reduce: CatalogText };
  readonly scene: SceneScreen;
}

function downstreamLaneShownOf(lane: DownstreamLane, effectLabelSaid: (label: string) => ViewText): DownstreamLaneShown {
  return {
    input: { event: lane.eventId, name: { key: 'chain.input' }, sub: lane.toService, payloads: lane.received ?? null, payloadBadge: lane.received && lane.received.length > 0 ? '◉ payload' : null },
    service: { name: lane.toService, index: lane.toIndex ?? null, event: lane.eventId, sub: lane.receivers },
    reactions: lane.reactions.map((reaction) => ({
      family: reaction.family,
      name: effectLabelSaid(reaction.label),
      sub: listed(reaction.reaction, 'dots'),
      tip: reaction.tip.join('\n'),
      neverSeen: reaction.neverSeen,
      payloads: reaction.payloads ?? null,
      payloadBadge: reaction.payloads && reaction.payloads.length > 0 ? '◉ payload' : null,
    })),
    onward: lane.onward.map((next) => downstreamLaneShownOf(next, effectLabelSaid)),
  };
}

// The label of an effect is given, not imported: the page, which declares these functions too, knows no import.
export function crossLanesScreenOf(lanes: { readonly downstream: readonly DownstreamLane[]; readonly upstream: readonly UpstreamLane[] }, effectLabelSaid: (label: string) => ViewText): LanesScreen {
  return {
    downstream: lanes.downstream.map((lane) => downstreamLaneShownOf(lane, effectLabelSaid)),
    upstream: lanes.upstream.map((lane) => ({
      service: { name: lane.fromService, sub: { key: 'chain.service' }, index: lane.fromIndex ?? null },
      output: { event: lane.eventId, name: { key: 'chain.output' }, sub: lane.fromService, payloads: lane.emitted ?? null, payloadBadge: lane.emitted && lane.emitted.length > 0 ? '◉ payload' : null },
    })),
    reveal: { down: lanes.downstream.length > 0 ? { key: 'chain.seeOutputs' } : null, up: lanes.upstream.length > 0 ? { key: 'chain.seeOrigin' } : null },
  };
}

export function zoomScreenOf(scenarios: readonly HeadScenario[], shownIndex: number, project: string | undefined, service: string, scene: SceneScreen): ZoomScreen {
  const best = zoomScenarioIndexOf(scenarios);
  const nameOf = (scenario: HeadScenario) => capitalizeFirst(strippedScenarioName(scenario));
  const current = scenarios[shownIndex];
  return {
    crumb: { project: project || '', service },
    chooser: {
      label: { key: 'chain.scenario' },
      options: scenarios.map((scenario, index) => ({
        label: catalogText('chain.option', { name: nameOf(scenario), outputs: catalogText('chain.outputs', { count: outputCountOf(scenario) }) }),
        best: index === best,
        on: index === shownIndex,
      })),
      reduce: { key: 'chain.reduce' },
    },
    scene: { ...scene, core: { ...scene.core, sub: current === undefined ? null : { text: nameOf(current), route: false }, draft: null }, handlers: null },
  };
}
