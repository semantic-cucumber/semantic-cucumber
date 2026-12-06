import { panelPayloadOf, type PayloadShown, type ProofShown, proofShownOf } from './call-panel-reading';
import { isPersonKind } from '../../../../ui/actor-kinds';

export function receiversOpenedOf(
  groups: readonly { readonly scenarios: readonly { readonly index: number }[] }[],
  opened: readonly number[] | null,
): number[] {
  if (opened !== null) return opened.slice();
  const all = groups.reduce((found: { readonly index: number }[], group) => found.concat(group.scenarios), []);
  return all.length === 1 ? [all[0]!.index] : [];
}

/** An event arrow as its panel reads it: its ends, its event, its key (`from|event|to`). */
export interface EventArrowShown {
  readonly from: string;
  readonly to?: string;
  readonly event: string;
  readonly key: string;
}

/** An event arrow's proof as the page's data gives it. */
export interface EventProofShown {
  readonly level: string;
  readonly reliability: string;
  readonly method: string;
  readonly said: string;
  readonly unattributed?: string;
  readonly groups: readonly {
    readonly useCase: string;
    readonly credible: boolean;
    readonly scenarios: readonly {
      readonly index: number;
      readonly title: string;
      readonly status: string;
      readonly note: string;
      readonly differences: readonly { readonly path: string; readonly said: string }[];
      readonly received?: string;
      readonly nearest?: string;
      readonly differs: readonly string[];
    }[];
  }[];
}

/** What the page knows around the event arrows: their payloads, their receivers' scenarios reached, their proofs, what leads to them. */
export interface EventArrowsKnown {
  readonly arrows: readonly {
    readonly fromService: string;
    readonly toService?: string;
    readonly eventId: string;
    readonly published?: string;
    readonly received?: string;
  }[];
  readonly receivers: Readonly<Record<string, number>>;
  readonly proofs: Readonly<Record<string, EventProofShown>>;
  readonly causes: Readonly<Record<string, readonly (readonly { readonly text: string; readonly depth: number }[])[]>>;
}

/** The words of an event arrow's panel, translated, their parameters left in. */
export interface EventPanelWords {
  readonly edgeOne: string;
  readonly edgeOther: string;
  readonly loose: string;
  readonly causesTitle: string;
  readonly reliability: string;
  readonly method: string;
  readonly unknown: string;
  readonly byNameOnly: string;
  readonly unjudged: string;
  readonly noCredible: string;
  readonly oneDifference: string;
  readonly differences: string;
  readonly published: string;
  readonly received: string;
  readonly nonePublished: string;
  readonly noneReceived: string;
}

export interface ReceiverShown {
  readonly index: number;
  readonly status: string;
  readonly title: string;
  readonly open: boolean;
  readonly note: string | null;
  readonly differences: { readonly title: string; readonly items: readonly { readonly path: string; readonly said: string }[] } | null;
  readonly published: PayloadShown;
  readonly received: PayloadShown;
}

export interface EventPanel {
  readonly title: string;
  readonly count: string;
  readonly causes: { readonly title: string; readonly paths: readonly (readonly { readonly text: string; readonly depth: number }[])[] } | null;
  readonly proof: ProofShown | null;
  readonly receivers: { readonly key: string; readonly groups: readonly { readonly useCase: string; readonly scenarios: readonly ReceiverShown[] }[] } | null;
  readonly carried: { readonly published: PayloadShown; readonly received: PayloadShown | null } | null;
}

/** An element of the map a service's link stands for, as the page knows it. */
export type LinkedElement =
  | { readonly kind: 'edge'; readonly from: string; readonly to?: string; readonly event: string; readonly key: string }
  | { readonly kind: 'incoming'; readonly index: number; readonly producer?: string }
  | {
      readonly kind: 'call';
      readonly index: number;
      readonly from: string;
      readonly to?: string;
      readonly system?: string;
      readonly candidates?: readonly string[];
    };

export interface LinkWords {
  readonly fromOutside: string;
  readonly unreceived: string;
  readonly unknown: string;
  readonly ambiguousCall: string;
  readonly outsideApi: string;
}

export interface LinkShown {
  readonly nature: 'event' | 'http';
  readonly event: string | null;
  readonly reach: string;
  readonly level: { readonly level: string; readonly reliability: string } | null;
  readonly note: string | null;
}

export interface TrunkPanel {
  readonly title: string;
  readonly said: string;
  readonly links: readonly LinkShown[];
}

export interface OriginWords {
  readonly kinds: Readonly<Record<string, string>>;
  readonly receives: string;
  readonly receivesPush: string;
  readonly fromOutside: string;
}

export interface OriginShown {
  readonly kind: string;
  readonly icon: 'person' | 'globe' | 'server' | 'event';
  readonly name: string;
  readonly label: string | null;
  readonly left: number;
  readonly top: number;
}

export function eventPanelOf(arrow: EventArrowShown, known: EventArrowsKnown, opened: readonly number[] | null, words: EventPanelWords): EventPanel {
  const from = arrow.from;
  const to = arrow.to;
  const reached = known.receivers[arrow.key] || 0;
  const count = (to ? (reached === 1 ? words.edgeOne : words.edgeOther).replace('{count}', String(reached)) : words.loose)
    .split('{from}')
    .join(from)
    .split('{to}')
    .join(to || '');
  const carried: { readonly published?: string; readonly received?: string } =
    known.arrows.filter((candidate) => candidate.fromService === from && candidate.toService === to && candidate.eventId === arrow.event)[0] || {};
  const proven = to ? known.proofs[arrow.key] : undefined;
  const paths = known.causes[arrow.key];
  const published = words.published.replace('{service}', from);
  const received = words.received.replace('{service}', to || '');
  const open = proven ? receiversOpenedOf(proven.groups, opened) : [];
  return {
    title: arrow.event,
    count,
    causes: paths ? { title: words.causesTitle, paths: paths.map((path) => path.map((step) => ({ text: step.text, depth: step.depth }))) } : null,
    proof: to ? proofShownOf(proven || { level: 'unjudged', reliability: words.unknown, method: words.byNameOnly, said: words.unjudged }, words) : null,
    receivers: proven
      ? {
          key: arrow.key,
          groups: proven.groups.map((group) => ({
            useCase: group.useCase + (group.credible ? '' : ' · ' + words.noCredible),
            scenarios: group.scenarios.map((scenario) => {
              const differing = scenario.differences.length;
              const counted = differing === 1 ? words.oneDifference : words.differences.replace('{count}', String(differing));
              return {
                index: scenario.index,
                status: scenario.status,
                title: scenario.title + (differing === 0 ? '' : ' · ' + counted),
                open: open.indexOf(scenario.index) >= 0,
                note: scenario.note ? scenario.note : null,
                differences:
                  differing === 0
                    ? null
                    : { title: counted, items: scenario.differences.map((difference) => ({ path: difference.path, said: difference.said })) },
                published: panelPayloadOf(
                  published,
                  scenario.nearest !== undefined ? scenario.nearest : carried.published,
                  words.nonePublished,
                  scenario.differs,
                ),
                received: panelPayloadOf(received, scenario.received, words.noneReceived, scenario.differs),
              };
            }),
          })),
        }
      : null,
    carried: proven
      ? null
      : {
          published: panelPayloadOf(published, carried.published, words.nonePublished, []),
          received: to ? panelPayloadOf(received, carried.received, words.noneReceived, []) : null,
        },
  };
}

export function linkShownOf(
  link: LinkedElement,
  outgoing: boolean,
  known: {
    readonly incoming: readonly { readonly eventIds: readonly string[] }[];
    readonly proofs: Readonly<Record<string, { readonly level: string; readonly reliability: string }>>;
    readonly calls: readonly { readonly proof?: { readonly level: string; readonly reliability: string } }[];
  },
  words: LinkWords,
): LinkShown {
  if (link.kind === 'incoming') {
    return {
      nature: 'event',
      event: known.incoming[link.index]!.eventIds.join(', '),
      reach: '← ' + (link.producer || '?'),
      level: null,
      note: words.fromOutside,
    };
  }
  const isEvent = link.kind === 'edge';
  const to = link.to;
  const other = outgoing ? to || (link.kind === 'call' ? link.system : undefined) || '?' : link.from;
  const proven =
    link.kind === 'edge'
      ? to
        ? known.proofs[link.key] || { level: 'unjudged', reliability: words.unknown }
        : undefined
      : to
        ? known.calls[link.index]!.proof
        : undefined;
  const ambiguous = link.kind === 'call' && link.candidates !== undefined;
  return {
    nature: isEvent ? 'event' : 'http',
    event: link.kind === 'edge' ? link.event : null,
    reach: (outgoing ? '→ ' : '← ') + other + (outgoing && !to && isEvent ? ' · ' + words.unreceived : ''),
    level: proven ? { level: proven.level, reliability: proven.reliability } : null,
    note: proven ? null : ambiguous ? words.ambiguousCall : !isEvent && !to ? words.outsideApi : null,
  };
}

export function trunkPanelOf(
  trunk: { readonly from: string; readonly event: string },
  branches: readonly LinkShown[],
  words: { readonly trunk: string },
): TrunkPanel {
  return { title: trunk.event, said: words.trunk.replace('{from}', trunk.from).replace('{count}', String(branches.length)), links: branches.slice() };
}

export function originOf(
  scenario: {
    readonly actor?: { readonly name: string; readonly kind?: string };
    readonly received?: { readonly event: string; readonly outside: boolean; readonly push?: true };
  },
  node: { readonly x: number; readonly y: number } | undefined,
  drawing: { readonly width: number; readonly height: number },
  words: OriginWords,
): OriginShown | null {
  const actor = scenario.actor;
  const received = scenario.received;
  if ((!actor && !received) || !node) return null;
  const place = { left: (node.x / drawing.width) * 100, top: (node.y / drawing.height) * 100 };
  if (actor) {
    const kind = actor.kind;
    const icon = kind === 'webhook' ? 'globe' : kind === undefined || isPersonKind(kind) ? 'person' : 'server';
    return { kind: kind || '', icon, name: actor.name, label: kind && words.kinds[kind] ? words.kinds[kind]! : null, ...place };
  }
  return {
    kind: 'event',
    icon: 'event',
    name: (received!.push ? words.receivesPush : words.receives).replace('{event}', received!.event),
    label: received!.outside ? words.fromOutside : null,
    ...place,
  };
}
