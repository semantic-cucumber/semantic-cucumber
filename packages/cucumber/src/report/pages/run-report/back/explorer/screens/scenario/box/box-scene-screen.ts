import { httpCodeToneOf, type HttpCodeTone, type ResponseTone } from '../../../../../../../ui/http-code-tone';
import { UNVERIFIED_KINDS, type UnverifiedKind, unverifiedRoutesCountOf } from '../../../../../../../../model/facts/run/observed-run';
import type { ViewText, CatalogText } from '../../../../../../../../support/view-text';
import { capitalizeFirst } from '../../../../../../../../support/text/capitalize-first';
import type { AbsenceTile, BoxReturn, BoxStage, BoxTile, BoxTrigger, TileHeading, TileState } from './box-stage';
import type { HeadRun } from './scenario-head';
import type { OutputCheck } from '../../../../../../../../model/judgements/project/outputs/output-check';
import { ACTOR_KINDS_IN_ORDER } from '../../../../../../../ui/actor-kinds';

export interface StaticCalls {
  readonly total: number;
  readonly calls: readonly { readonly label?: string; readonly method: string; readonly path: string; readonly count: number; readonly payloads?: readonly unknown[] }[];
}

/** An API call nothing declares may read or write: listed apart, folded, until an operation says which. */
export function staticCallsOfRun(run: HeadRun | undefined): StaticCalls {
  const calls = run?.staticCalls ?? [];
  return {
    total: calls.reduce((sum, call) => sum + call.count, 0),
    calls: calls.map((call) => {
      const cut = call.operation ? call.operation.lastIndexOf(':') : -1;
      return {
        ...(call.operation ? { label: `${call.operation.slice(0, cut)} · ${call.operation.slice(cut + 1)}` } : {}),
        method: call.method,
        path: call.path,
        count: call.count,
        ...(call.samples && call.samples.length
          ? { payloads: [{ system: call.operation || `${call.method} ${call.path}`, change: { kind: 'entries', count: call.count }, samples: call.samples }] }
          : {}),
      };
    }),
  };
}

export interface HandlersNote {
  readonly question: CatalogText;
  readonly text: CatalogText;
  readonly items: readonly CatalogText[] | null;
}

export function handlersNoteOf(uncheckedSeen: boolean): HandlersNote {
  return uncheckedSeen
    ? { question: { key: 'box.handlers.question' }, text: { key: 'box.handlers.ifSoList' }, items: [{ key: 'box.handlers.provenance' }, { key: 'box.handlers.unchecked' }] }
    : { question: { key: 'box.handlers.question' }, text: { key: 'box.handlers.ifSo' }, items: null };
}

export interface SceneLabels {
  readonly readableLabel: (identifier: string) => string;
  readonly pageLabel: (route: string) => string;
  readonly statusSaid: (status: string) => ViewText;
  readonly typeSaid: (family: string) => ViewText;
  readonly effectLabelSaid: (label: string) => ViewText;
  /** The text in the reader's language: a label is left out when it reads as the title or the sub-title. */
  readonly say: (text: ViewText) => string;
}

export interface SceneRunReading {
  readonly otherReactions?: readonly unknown[];
  readonly undeclaredTables?: readonly unknown[];
  readonly undeclaredCalls?: readonly { readonly method: string; readonly path: string; readonly count: number }[];
  readonly unverifiedCalls?: Readonly<Record<UnverifiedKind, readonly { readonly method: string; readonly path: string; readonly count: number }[]>>;
  readonly staticCalls?: HeadRun['staticCalls'];
}

export interface SceneTileShown {
  readonly kind: 'tile';
  readonly family: string;
  readonly system: string;
  readonly state: TileState;
  readonly title: string;
  readonly sub: string | null;
  readonly operation: { readonly text: string; readonly title: string } | null;
  readonly type: ViewText;
  readonly label: ViewText | null;
  readonly payloads: readonly unknown[];
  readonly key?: string;
  readonly payloadBadge: string | null;
}

export interface SceneAbsenceShown {
  readonly kind: 'absence';
  readonly family: string;
  readonly system: string;
  readonly title: string;
  readonly sub: string | null;
  readonly check: OutputCheck;
  readonly label: ViewText;
  readonly state: CatalogText;
}

/** What comes back from an output to the use case, drawn dashed: the library cannot say the application reads it. */
export interface SceneReturnShown {
  readonly system: string;
  readonly key?: string;
  readonly label: ViewText;
  readonly tone: HttpCodeTone | 'down';
  readonly title: CatalogText;
  readonly payloads: readonly unknown[];
}

export type SceneTrigger =
  | { readonly actors: readonly { readonly name: string; readonly icon: 'globe' | 'server' | 'person'; readonly kind: ViewText | null }[] }
  | { readonly event: string; readonly label: CatalogText; readonly payloads: readonly unknown[] | null }
  | { readonly requests: readonly { readonly line: string; readonly useCase: CatalogText }[] }
  | { readonly unknown: CatalogText };

export interface CallsSection {
  readonly title: CatalogText;
  readonly why: CatalogText;
  readonly calls: readonly { readonly label: string | null; readonly line: string; readonly times: CatalogText; readonly payloads: readonly unknown[] | null }[];
}

/** What the scene of a Box shows, every text decided; the drawing of its wires stays the page's. */
export interface SceneScreen {
  readonly trigger: SceneTrigger;
  readonly headings: { readonly inputs: CatalogText; readonly outputs: CatalogText };
  readonly inputs: readonly SceneTileShown[];
  readonly outputs: readonly (SceneTileShown | SceneAbsenceShown)[];
  readonly returns: readonly SceneReturnShown[];
  readonly noInput: CatalogText | null;
  readonly noOutput: CatalogText | null;
  readonly core: {
    readonly kind: CatalogText;
    readonly name: string;
    readonly sub: { readonly text: string; readonly route: boolean } | null;
    readonly status: { readonly status: string; readonly label: ViewText } | null;
    readonly draft: { readonly watermark: CatalogText; readonly banner: CatalogText } | null;
  };
  readonly http: { readonly codes: readonly { readonly code: string; readonly tone: ResponseTone }[]; readonly label: ViewText; readonly payloads?: readonly unknown[] } | null;
  readonly handlers: HandlersNote | null;
  readonly unmocked: CatalogText | null;
  readonly undeclaredCalls: CallsSection | null;
  readonly unverifiedCalls: UnverifiedSection | null;
  readonly staticCalls: CallsSection | null;
}

function sceneTriggerOf(trigger: BoxTrigger, actorKinds: Readonly<Record<string, string>>): SceneTrigger {
  if ('actors' in trigger)
    return {
      actors: trigger.actors.map((actor) => {
        const kind = actorKinds[actor.name];
        return {
          name: capitalizeFirst(actor.name),
          icon: kind === 'webhook' ? 'globe' : kind && kind !== 'human' && kind !== 'anonymous' ? 'server' : 'person',
          kind: kind ? ((ACTOR_KINDS_IN_ORDER as readonly string[]).includes(kind) ? ({ key: `actorKind.${kind}` } as CatalogText) : kind) : null,
        };
      }),
    };
  if ('event' in trigger) return { event: trigger.event, label: { key: 'box.eventReceived' }, payloads: trigger.payloads ?? null };
  if ('requests' in trigger)
    return {
      requests: trigger.requests.map((request) => ({
        line: `${request.method.toUpperCase()} ${request.path}`,
        useCase: request.useCase ? { key: 'box.request.useCase', params: { useCase: request.useCase } } : { key: 'box.request.noUseCase' },
      })),
    };
  return { unknown: { key: 'box.unknownActor' } };
}

const ABSENCE_STATES: Readonly<Record<OutputCheck, CatalogText>> = { verified: { key: 'box.absenceVerified' }, broken: { key: 'box.absenceBroken' }, unplayed: { key: 'box.absenceUnplayed' } };

function sceneTileOf(tile: BoxTile | AbsenceTile, labels: SceneLabels): SceneTileShown | SceneAbsenceShown {
  const { title, sub } = headingShownOf(tile.heading);
  if (tile.kind === 'absence')
    return { kind: 'absence', family: tile.family, system: tile.system, title, sub, check: tile.check, label: labels.effectLabelSaid(tile.label), state: ABSENCE_STATES[tile.check] };
  const label: ViewText = 'key' in tile.label ? tile.label : 'systemLabel' in tile.label ? labels.effectLabelSaid(tile.label.systemLabel) : tile.label.text;
  const read = labels.say(label);
  return {
    kind: 'tile',
    family: tile.family,
    system: tile.system,
    ...(tile.key === undefined ? {} : { key: tile.key }),
    state: tile.state,
    title,
    sub,
    operation: tile.heading.operation ? { text: tile.heading.operation, title: tile.heading.description || tile.heading.operation } : null,
    type: labels.typeSaid(tile.family),
    label: !read || read === title || read === sub ? null : label,
    payloads: tile.payloads,
    payloadBadge: tile.payloads.length > 0 ? '◉ payload' : null,
  };
}

function headingShownOf(heading: TileHeading): { readonly title: string; readonly sub: string | null } {
  return { title: heading.backend !== undefined ? capitalizeFirst(heading.backend) : (heading.title ?? ''), sub: heading.sub || null };
}

function sceneReturnOf(back: BoxReturn): SceneReturnShown {
  const { label, tone } = back.down
    ? { label: { key: 'box.return.down' } as ViewText, tone: 'down' as const }
    : back.status === undefined
      ? { label: { key: 'box.return.answer' } as ViewText, tone: 'neutral' as const }
      : { label: String(back.status), tone: httpCodeToneOf(back.status) };
  return { system: back.system, ...(back.key === undefined ? {} : { key: back.key }), label, tone, title: { key: 'box.return.title' }, payloads: back.payloads };
}

function callsSectionOf(
  title: CatalogText,
  why: CatalogText,
  calls: readonly ShownCall[],
): CallsSection | null {
  if (calls.length === 0) return null;
  return {
    title,
    why,
    calls: calls.map(callLineOf),
  };
}

type ShownCall = { readonly label?: string; readonly method: string; readonly path: string; readonly count: number; readonly payloads?: readonly unknown[] };

function callLineOf(call: ShownCall): CallsSection['calls'][number] {
  return {
    label: call.label ?? null,
    line: `${call.method} ${call.path}`,
    times: { key: 'box.undeclaredCalls.times', params: { count: call.count } },
    payloads: call.payloads ?? null,
  };
}

export interface UnverifiedSection {
  readonly title: CatalogText;
  readonly why: CatalogText;
  readonly groups: readonly { readonly label: CatalogText; readonly calls: CallsSection['calls'] }[];
}

function unverifiedSectionOf(unverified: SceneRunReading['unverifiedCalls']): UnverifiedSection | null {
  if (unverified === undefined) return null;
  const groups = UNVERIFIED_KINDS.filter((kind) => unverified[kind].length > 0).map((kind) => ({ label: { key: `unverified.${kind}` } as CatalogText, calls: unverified[kind].map(callLineOf) }));
  return groups.length === 0 ? null : { title: { key: 'unverified.title', params: { count: unverifiedRoutesCountOf(unverified) } }, why: { key: 'unverified.why' }, groups };
}

// The labels are given, not imported: the page, which declares this function too, knows no import.
export function boxSceneScreenOf(
  stage: BoxStage,
  run: SceneRunReading | undefined,
  status: string | undefined,
  headed: boolean,
  actorKinds: Readonly<Record<string, string>>,
  labels: SceneLabels,
): SceneScreen {
  const core = stage.core;
  const sub = !core.sub
    ? null
    : 'journey' in core.sub
      ? { text: core.sub.journey.map(labels.pageLabel).join(' › '), route: false }
      : 'route' in core.sub
        ? { text: core.sub.route, route: true }
        : { text: capitalizeFirst(core.sub.scenario), route: false };
  const undeclared = run?.undeclaredCalls ?? [];
  const statics = staticCallsOfRun(run as HeadRun | undefined);
  return {
    trigger: sceneTriggerOf(stage.trigger, actorKinds),
    headings: { inputs: { key: 'box.inputs' }, outputs: { key: 'box.outputs' } },
    inputs: stage.inputs.map((tile) => sceneTileOf(tile, labels) as SceneTileShown),
    outputs: stage.outputs.map((tile) => sceneTileOf(tile, labels)),
    returns: stage.returns.map(sceneReturnOf),
    noInput: stage.inputs.length === 0 ? { key: 'box.noInput' } : null,
    noOutput: stage.outputs.length === 0 ? { key: 'box.noSideEffect' } : null,
    core: {
      kind: { key: core.kind === 'scenario' ? 'box.core.scenario' : 'box.core.useCase' },
      name: 'text' in core.name ? core.name.text : capitalizeFirst(core.name.scenario),
      sub,
      status: !headed && status ? { status, label: labels.statusSaid(status) } : null,
      draft: core.drafts ? { watermark: { key: 'box.draft' }, banner: { key: 'box.draftBanner', params: { count: core.drafts } } } : null,
    },
    http: httpShownOf(stage),
    handlers: stage.eventTriggered ? handlersNoteOf((run?.otherReactions ?? []).length + (run?.undeclaredTables ?? []).length > 0) : null,
    unmocked: unmockedNoteOf(stage),
    undeclaredCalls: callsSectionOf({ key: 'box.undeclaredCalls.title', params: { count: undeclared.length } }, { key: 'box.undeclaredCalls.why' }, undeclared),
    unverifiedCalls: unverifiedSectionOf(run?.unverifiedCalls),
    staticCalls: callsSectionOf({ key: 'box.staticCalls.title', params: { count: statics.total } }, { key: 'box.staticCalls.why' }, statics.calls),
  };
}

function unmockedNoteOf(stage: BoxStage): CatalogText | null {
  const count = stage.inputs.filter((tile) => tile.state === 'unmocked').length;
  return count === 0 ? null : { key: 'box.unmocked.why', params: { count } };
}

function httpShownOf(stage: BoxStage): SceneScreen['http'] {
  const payloads = stage.answer === undefined ? {} : { payloads: stage.answer };
  if (stage.unanswered !== undefined) {
    const { expected } = stage.unanswered;
    return { codes: [], label: { key: 'box.http.unanswered', params: { count: expected.length, expected: expected.join(', ') } }, ...payloads };
  }
  if (stage.unexpected !== undefined) {
    const { expected, received } = stage.unexpected;
    return { codes: [{ code: received, tone: 'failed' }], label: { key: 'box.http.unexpected', params: { expected: expected.join(', '), received } }, ...payloads };
  }
  return stage.outcomes.length > 0 ? { codes: stage.outcomes.map((outcome) => ({ code: outcome.code, tone: outcome.tone })), label: 'HTTP', ...payloads } : null;
}
