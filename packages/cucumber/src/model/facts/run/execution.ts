/**
 * The execution overlay — what actually happened when the scenarios ran, merged
 * onto the static analysis. Optional: without it, the report is the analysis alone.
 *
 * Scenarios are keyed by feature basename + name rather than full path: the
 * analysis paths are relative to its root, the runtime's to the working
 * directory, and the two need not agree.
 */
import { gravestStatusOf, UNTALLIED_STATUSES } from './run-statuses';

import type { Adapters } from '@semantic-cucumber/system/adapters';
import type { NarrativeRole } from '../../../vocabulary/steps/narrative-role';
import type { SequenceDiagram, SequenceView } from '../../sequence';
import type { ScenarioResponse } from '../../judgements/project/scenario-response';
import type { SharedNode } from '@semantic-cucumber/replay/internal';
import { ReplayProjector, type ReplayAssetContent, type ReplayView } from './replay-view';
import { scenarioKey } from '../../../vocabulary/scenario-identity';
import type { MigrationProgress } from '../../judgements/project/migration/migration';
import type { StackMatrix } from '../../judgements/project/run/stack-matrix';
import type { FailedHook, StepOutcome } from './step-outcomes';
import type { ActRecord, AnsweredAct, OperationCalls, UndeclaredCall, StaticCall, EarlyEmptiness, UnmockedQuery, SentMessage, ObservedScenario, UndeclaredTable, OutageMet, ScopedAct, UnverifiedCalls, Unobserved, RefusalFacts } from './observed-run';
import { parseVariantName } from '../../../configuration/project/variant-names';
import type { RunFilter } from '../../../configuration/project/run-stacks';
import type { SuitePlayed } from '../../../configuration/project/run-filter';
import type { RecordedPageScope } from '../../../vocabulary/page-scope';

export type ScenarioStatus =
  | 'passed'
  | 'failed'
  | 'pending'
  | 'skipped'
  | 'undefined'
  | 'ambiguous'
  | 'unknown';

/** A run recorded by an older version carries instead a `summary` already written in French, which the view shows as is. */
export type EffectChange =
  | { readonly kind: 'entries'; readonly count: number }
  /** A fingerprint: only the net count is known, not the rows (non-zero). */
  | { readonly kind: 'countChange'; readonly delta: number }
  /** A fingerprint that moved at a constant count. */
  | { readonly kind: 'contentChanged' }
  /** What a state read at present keeps now, a list counted: its value, not a change. */
  | { readonly kind: 'keptNow'; readonly count?: number }
  | { readonly kind: 'noLongerKept' }
  | { readonly kind: 'state'; readonly created: number; readonly updated: number; readonly removed: number }
  | { readonly kind: 'moved' };

/** A side effect no phrase measures (see effects/execution-log). */
export interface SilentEffect {
  readonly system: string;
  /**
   * The parent system's canonical identity (`backend:name`), the join key towards the declaration and the sequence
   * view, insensitive to the descent separator; `system` is the display label.
   */
  readonly systemKey?: string;
  /** The real name of a leaf whose `system` label shortens it, `inventory:reservations:reserveStock`: the name a declared output is matched by. */
  readonly systemName?: string;
  /** The operations read by a slice whose own name is not theirs. */
  readonly partsRead?: readonly string[];
  readonly change: EffectChange;
  /** Bounded. */
  readonly samples: readonly string[];
  /** A DOM output's data-URI capture, shown on click; absent elsewhere: a database is not photographed. */
  readonly capture?: string;
  /** What the DOM output's selector represents. */
  readonly description?: string;
}

/** The mirror of `SilentEffect`: measured, with what actually left, attached to the matching output tile. */
export interface ObservedEffect {
  readonly system: string;
  /** See `SilentEffect.systemKey`. */
  readonly systemKey?: string;
  /** See `SilentEffect.systemName`. */
  readonly systemName?: string;
  /** See `SilentEffect.partsRead`. */
  readonly partsRead?: readonly string[];
  readonly change: EffectChange;
  readonly samples: readonly string[];
  /** See `SilentEffect.capture`. */
  readonly capture?: string;
  /** See `SilentEffect.description`. */
  readonly description?: string;
  /** On a read of the screen: the rank of the step whose check read it, among the steps of the scenario. */
  readonly step?: number;
}

/** The black box's input seeded by the `Given` steps: the diff of the Given window, setup excluded. */
export interface SeededState {
  readonly system: string;
  readonly change: EffectChange;
  readonly samples: readonly string[];
}

/** What a mocked query returned to the application during the `When`: read, never produced. */
export interface ConsumedQuery {
  readonly system: string;
  /** A command the act sent: an output, read only where the scenario declares reading it; absent, a query. */
  readonly kind?: 'query' | 'command';
  /** See `SilentEffect.systemKey`. */
  readonly systemKey?: string;
  /** See `SilentEffect.systemName`. */
  readonly systemName?: string;
  readonly change: EffectChange;
  readonly samples: readonly string[];
}

/**
 * An event trigger is injected, not produced, so no other channel carries it: captured apart so the "event received"
 * box shows its payload. `id` is the wire `type`.
 */
export interface ReceivedEvent {
  readonly id: string;
  readonly samples: readonly string[];
  /** Each sample's content, as the step gave it before the project's message factory wrapped it; same order. */
  readonly contents?: readonly string[];
}

/**
 * The SUT's input exchange as the lib's HTTP client captured it (it is the caller): OTel does not record
 * bodies. Joined to the input arrow by method + path.
 */
export interface CapturedExchange {
  readonly method: string;
  /** Matched against the span's `url.path`. */
  readonly path: string;
  /** Serialized and bounded. */
  readonly request?: string;
  /** Serialized and bounded; its shape is the project's. */
  readonly response?: string;
}

/** A replay keyframe tied to the scenario step during which it was taken. */
export interface ReplayKeyframe extends Adapters.DomKeyframe {
  /** The step's index in the scenario, background steps included. */
  readonly step: number;
  readonly role?: NarrativeRole;
  /** The screen the step failed on — never a state an assertion verified. */
  readonly failed?: true;
  /** The use case of the screen playing when the image was taken; none for a gesture outside one. */
  readonly useCase?: string;
  /** Who was acting on the screen and as what, when the image was taken; none before the scenario's first gesture. */
  readonly act?: ActRecord;
  /** The actor whose `authenticate()` was playing: the sign-in prepares that actor, its gestures are nobody's act. */
  readonly signingIn?: string;
}

/**
 * Why a scenario's unchecked effects accuse no one: it has no When, a When received an event (several handlers may
 * hear it), a front's Whens did not play one use case alone, or a step from the When on is not semantic.
 */
export type EffectsNotJudged = 'noAct' | 'eventReceived' | 'notOneUseCase' | 'formerStep';

/** A target a scenario waited for, shown, without acting on it: the sign the page was ready. */
export interface Landmark {
  readonly step: number;
  readonly locator: Adapters.SerializedLocator;
  /** The address of the page it showed on. */
  readonly url: string;
}

export interface ScenarioRun extends RefusalFacts {
  readonly feature: string;
  readonly scenario: string;
  /** The line of the scenario, or of its `Examples` row: what tells two homonyms apart. */
  readonly line: number;
  readonly status: ScenarioStatus;
  readonly durationMs: number;
  /** The injected trace's id, the key of the scenario's sequence. */
  readonly traceId?: string;
  readonly sequence?: SequenceDiagram;
  readonly silentEffects?: readonly SilentEffect[];
  /** What no phrase checked in a scenario an event triggered: other reactions of the event, never blamed. */
  readonly otherReactions?: readonly SilentEffect[];
  readonly observedEffects?: readonly ObservedEffect[];
  /** What a state check of the screen read when it passed: neither a change nor its absence, the output as shown. */
  readonly screenReads?: readonly ObservedEffect[];
  /** The targets the scenario waited for without acting on them (`actor.waitFor`), each with its step. */
  readonly landmarks?: readonly Landmark[];
  /** Where each page listed is shown, kept beside the first replay of a run: whose an element seen is. */
  readonly pageScopes?: readonly RecordedPageScope[];
  /** The systems a phrase measured and found unchanged — an asserted absence, which has no payload. */
  readonly measuredUnchanged?: readonly string[];
  /** The stubs the scenario posed and its act never called. */
  readonly uncalledStubs?: readonly string[];
  readonly outages?: readonly OutageMet[];
  /** The tables no view declares that the act wrote: shown with their remedy, never blamed. */
  readonly undeclaredTables?: readonly UndeclaredTable[];
  /** The external API routes the act called that no operation declares, with their remedy. */
  readonly undeclaredCalls?: readonly UndeclaredCall[];
  /** On a front, the undeclared calls in place of `undeclaredCalls`: observed and sorted, never claimed missing. */
  readonly unverifiedCalls?: UnverifiedCalls;
  /** The calls each declared operation received during the act, read in the mocks' journal; absent before d20. */
  readonly outboundCalls?: readonly OperationCalls[];
  /** The act calls a static mapping of the suite served: the scenario relied on them without preparing them. */
  readonly staticCalls?: readonly StaticCall[];
  readonly unmockedQueries?: readonly UnmockedQuery[];
  readonly earlyEmptiness?: readonly EarlyEmptiness[];
  /** `run --observe`: what each step touched, declared or not. */
  readonly observed?: ObservedScenario;
  /**
   * The stubs called before the `When` step an event arrived in, and not since: the act before the reaction.
   * Empty when there are none, absent when no event arrived or the run is older than this field.
   */
  readonly stubsOfTheActBefore?: readonly string[];
  /** The rule that kept the scenario's unchecked effects from accusing it; absent when they are judged its own. */
  readonly effectsNotJudged?: EffectsNotJudged;
  /**
   * Not migrated yet, a step from its When on playing a former body, and it moved a system: that body may check what
   * moved, so its effects accuse no one. A former step before the When checks nothing of it, and leaves it judged.
   */
  readonly movedWhileNotMigrated?: true;
  /** What such a scenario moved that no phrase checked: never an accusation, its check unknown. */
  readonly effectsWhileNotMigrated?: readonly SilentEffect[];
  /** The application routes its `When` steps called, by whatever client: what a scenario not migrated yet tests. */
  readonly sutCalls?: readonly { readonly method: string; readonly path: string }[];
  /** The infra gave no address of the application: its calls were not recorded, `sutCalls` tells nothing. */
  readonly sutCallsUnrecorded?: true;
  /** When Cucumber started it, its last attempt when it was played again, in milliseconds since the epoch. */
  readonly startedAt?: number;
  /** When the run that played it ended, in milliseconds since the epoch; absent from a run written by an older version. */
  readonly endedAt?: number;
  readonly seededStates?: readonly SeededState[];
  readonly consumedQueries?: readonly ConsumedQuery[];
  readonly receivedEvents?: readonly ReceivedEvent[];
  /** What its steps sent to the service, any step: what it receives, for the map only — never its event cases. */
  readonly sentMessages?: readonly SentMessage[];
  readonly requests?: readonly CapturedExchange[];
  /** The DOM keyframes of a front scenario, for the replay. */
  readonly replay?: readonly ReplayKeyframe[];
  /** Each actor's authentication state as its acts showed it — once per (actor, state). */
  readonly acts?: readonly ActRecord[];
  /** The acts that targeted resources, with the scopes declared for actor and resources. */
  readonly scopedActs?: readonly ScopedAct[];
  /** The code each act got, in the order they ran: what the scenario's response is judged on. */
  readonly answeredActs?: readonly AnsweredAct[];
  /** The stacks the run played on, combined — `postgres + mongo`. */
  readonly stack?: string;
  /** The tag filter the stacks and `--tags` put on the run. */
  readonly filter?: RunFilter;
  /** What the run that played it played of the suite, as whoever started it wrote it. */
  readonly suitePlayed?: SuitePlayed;
  /** Cucumber never started it: it stopped the run before, at a failure under fail-fast. */
  readonly notStarted?: true;
  /** Played with `--all-scenarios`: whether the stack's expression marks this scenario as migrated. */
  readonly migration?: { readonly tags: string; readonly marked: boolean };
  /** Cucumber played without strict mode: a scenario to do did not fail the run. */
  readonly notStrict?: true;
  /** Played outside `semantic-cucumber run`, which alone plays the ways of doing declared by `.via`. */
  readonly playedOutsideRun?: true;
  /** Each step and how it went: the report marks the failing one in the Gherkin, with its error. */
  readonly steps?: readonly StepOutcome[];
  /** What the run could not see of its systems, and why; absent when it saw them all, or was played before it was kept. */
  readonly unobserved?: readonly Unobserved[];
  /** The hooks that failed: what stopped a scenario none of whose steps failed. */
  readonly failedHooks?: readonly FailedHook[];
}

export interface ExecutionSummary {
  readonly passed: number;
  readonly failed: number;
  readonly pending: number;
  readonly skipped: number;
  /** undefined + ambiguous + unknown — the steps the runner could not resolve. */
  readonly other: number;
  /** Every execution, variants of a way of doing included. */
  readonly total: number;
  /** The executions that replayed a scenario with an alternative way. */
  readonly variants: number;
  readonly durationMs: number;
  /** The latest end of the runs, for "Last run". */
  readonly endedAt?: number;
  /** The scenarios played, each once whatever its ways and stacks; absent from older models. */
  readonly scenarios?: ScenarioTally;
  readonly notStrict?: true;
  readonly playedOutsideRun?: true;
}

/** Scenarios, not executions: green only when every execution of the scenario passed. */
export interface ScenarioTally {
  readonly passed: number;
  readonly failed: number;
  /** Not failed, but with a step the runner could not resolve. */
  readonly other: number;
  /** Neither failed nor unresolved, yet not passed: pending or skipped. Absent when none, as in a model frozen before it. */
  readonly unfinished?: number;
  /** Each status a scenario neither passed nor failed ended on, by name; absent from a model frozen before it. */
  readonly byStatus?: Readonly<Partial<Record<UntalliedStatus, number>>>;
  readonly total: number;
}

export type UntalliedStatus = Exclude<ScenarioStatus, 'passed' | 'failed'>;

const RESOLVED: readonly ScenarioStatus[] = ['passed', 'failed', 'pending', 'skipped'];

/** The scenario tally of a summary; a model frozen before it was kept counts its executions. */
export function scenarioTallyOf(summary: Pick<ExecutionSummary, 'passed' | 'failed' | 'total' | 'scenarios'> & { readonly other?: number }): ScenarioTally {
  return summary.scenarios ?? { passed: summary.passed, failed: summary.failed, other: summary.other ?? 0, total: summary.total };
}

export function scenarioTally(runs: readonly Pick<ScenarioRun, 'feature' | 'line' | 'scenario' | 'status'>[]): ScenarioTally {
  const statuses = new Map<string, ScenarioStatus[]>();
  for (const run of runs) {
    const key = referenceKeyOf(run);
    statuses.set(key, [...(statuses.get(key) ?? []), run.status]);
  }
  const all = [...statuses.values()];
  const passed = all.filter((own) => own.every((status) => status === 'passed')).length;
  const failed = all.filter((own) => own.includes('failed')).length;
  const other = all.filter((own) => !own.includes('failed') && own.some((status) => !RESOLVED.includes(status))).length;
  const unfinished = all.length - passed - failed - other;
  const byStatus: Partial<Record<UntalliedStatus, number>> = {};
  for (const own of all.filter((statuses) => !statuses.includes('failed'))) {
    const gravest = UNTALLIED_STATUSES.find((status) => status === gravestStatusOf(own));
    if (gravest !== undefined) byStatus[gravest] = (byStatus[gravest] ?? 0) + 1;
  }
  return { passed, failed, other, ...(unfinished > 0 ? { unfinished } : {}), ...(Object.keys(byStatus).length > 0 ? { byStatus } : {}), total: all.length };
}

export interface Execution {
  readonly summary: ExecutionSummary;
  readonly byScenario: Readonly<
    Record<
      string,
      {
        readonly status: ScenarioStatus;
        readonly durationMs: number;
        /** Cucumber never started it: it stopped the run before, at a failure under fail-fast. */
        readonly notStarted?: true;
        readonly traceId?: string;
        readonly sequence?: SequenceDiagram;
        /** The sequence as drawn, projected from the run — see `sequence-view`. */
        readonly sequenceView?: SequenceView;
        readonly silentEffects?: readonly SilentEffect[];
        readonly otherReactions?: readonly SilentEffect[];
        readonly effectsWhileNotMigrated?: ScenarioRun['effectsWhileNotMigrated'];
        /** The stubs the scenario posed and its act never called: the frozen model alone tells them. */
        readonly uncalledStubs?: readonly string[];
        readonly outages?: readonly OutageMet[];
        readonly undeclaredTables?: readonly UndeclaredTable[];
        readonly undeclaredCalls?: readonly UndeclaredCall[];
        readonly unverifiedCalls?: UnverifiedCalls;
        readonly outboundCalls?: readonly OperationCalls[];
        readonly staticCalls?: readonly StaticCall[];
        readonly unmockedQueries?: readonly UnmockedQuery[];
        readonly observed?: ObservedScenario;
        readonly observedEffects?: readonly ObservedEffect[];
        readonly screenReads?: readonly ObservedEffect[];
        readonly seededStates?: readonly SeededState[];
        readonly consumedQueries?: readonly ConsumedQuery[];
        readonly receivedEvents?: readonly ReceivedEvent[];
        readonly sentMessages?: ScenarioRun['sentMessages'];
        readonly requests?: readonly CapturedExchange[];
        readonly sutCalls?: ScenarioRun['sutCalls'];
        /** The frames to replay, pointed at `replayAssets`. */
        readonly replay?: ReplayView;
        readonly failedHooks?: readonly FailedHook[];
        /** What the run could not see of its systems, and why; absent when it saw them all, or was played before it was kept. */
  readonly unobserved?: readonly Unobserved[];
        readonly steps?: readonly StepOutcome[];
        readonly answeredActs?: readonly AnsweredAct[];
        /** The code the scenario's act got, judged against the one it expects. */
        readonly response?: ScenarioResponse;
      } & Pick<ScenarioRun, 'earlyEmptiness' | 'cutWaySteps'>
    >
  >;
  /** No call to the application was recorded, the infra giving no address of it: what scenarios played of the API is unknown. */
  readonly sutCallsUnrecorded?: true;
  /** The stacks the runs played on, each once — what the report names in its header. */
  readonly stacks?: readonly string[];
  /** The run's tag filter, and how many of the declared scenarios it played: how far a migration has come. */
  readonly filter?: RunFilter & { readonly played: number };
  /** What the run played of the suite, as it wrote it itself. */
  readonly suitePlayed?: SuitePlayed;
  /** Played with `--all-scenarios`: the migrated scenarios, those ready to be marked, and the regressions. */
  readonly migration?: MigrationProgress;
  /** Played with `--stack all`: each scenario on each stack, and where they disagree. */
  readonly matrix?: StackMatrix;
  /** By scenario key, the variants that replayed it with another way of doing. */
  readonly variants?: Readonly<Record<string, readonly ScenarioVariant[]>>;
  /** The assets the replays use, by hash — shared by every scenario of the run. */
  readonly replayAssets?: Readonly<Record<string, ReplayAssetContent>>;
  /** The DOM subtrees the replays' frames are restored from, each kept once for the run. */
  readonly replayNodes?: Readonly<Record<string, SharedNode>>;
}

/** A scenario replayed with an alternative way: its own execution, under its own key. */
export interface ScenarioVariant {
  readonly way: string;
  readonly key: string;
  readonly status: ScenarioStatus;
  readonly cutWaySteps?: readonly string[];
}

/**
 * Variants run from a copy of their feature, written outside the project: each takes back the
 * feature of the scenario it varies, so that nothing downstream sees the copy's path.
 */
export function withReferenceFeatures(runs: readonly ScenarioRun[]): ScenarioRun[] {
  const featureByKey = new Map(runs.map((run) => [runKey(run), run.feature]));
  return runs.map((run) => {
    const { scenario, way } = parseVariantName(run.scenario);
    const feature = way === undefined ? undefined : featureByKey.get(runKey(run, scenario));
    return feature === undefined ? run : { ...run, feature };
  });
}

/** The key of a run, or of the scenario it varies when given that scenario's name. */
export function runKey(run: Pick<ScenarioRun, 'feature' | 'line' | 'scenario'>, scenario = run.scenario): string {
  return scenarioKey(run.feature, run.line, scenario);
}

/** The key of the scenario a run played: its own, or the one its variant replays with another way of doing. */
export function referenceKeyOf(run: Pick<ScenarioRun, 'feature' | 'line' | 'scenario'>): string {
  return runKey(run, parseVariantName(run.scenario).scenario);
}

// A list nothing filled says nothing: the model keeps it only once something is in it.
const LISTS_KEPT_WHEN_FILLED = ['landmarks', 'silentEffects', 'otherReactions', 'effectsWhileNotMigrated', 'uncalledStubs', 'outages', 'undeclaredTables', 'undeclaredCalls', 'answeredActs', 'screenReads', 'unmockedQueries', 'earlyEmptiness', 'steps', 'failedHooks', 'unobserved', 'cutWaySteps'] as const;

function filledListsOf(run: ScenarioRun, names: readonly (typeof LISTS_KEPT_WHEN_FILLED)[number][]): Partial<ScenarioRun> {
  return Object.fromEntries(names.flatMap((name) => ((run[name]?.length ?? 0) > 0 ? [[name, run[name]]] : [])));
}

/** What the runs say of the share of the suite they played: their tag filter with the scenarios played, and what whoever started them wrote. */
function shareOfTheSuiteOf(runs: readonly ScenarioRun[], played: number): Pick<Execution, 'filter' | 'suitePlayed'> {
  const filter = runs.find((run) => run.filter !== undefined)?.filter;
  const suitePlayed = runs.find((run) => run.suitePlayed !== undefined)?.suitePlayed;
  return { ...(filter !== undefined ? { filter: { ...filter, played } } : {}), ...(suitePlayed !== undefined ? { suitePlayed } : {}) };
}

/** When a run ended, on the last of its stacks: each scenario bears the end of the run of its stack; none when none tells. */
export function latestEndOf(runs: readonly Pick<ScenarioRun, 'endedAt'>[]): number | undefined {
  return runs.reduce<number | undefined>((latest, { endedAt }) => (endedAt === undefined || (latest !== undefined && latest > endedAt) ? latest : endedAt), undefined);
}

export function buildExecution(runs: readonly ScenarioRun[], replayAssets?: Adapters.ReplayAssets): Execution {
  const byScenario: Record<
    string,
    { status: ScenarioStatus; durationMs: number; traceId?: string; sequence?: SequenceDiagram; notStarted?: true }
  > = {};
  const replays = new ReplayProjector(replayAssets);
  let replayed = false;
  const summary = { passed: 0, failed: 0, pending: 0, skipped: 0, other: 0, total: 0, variants: 0, durationMs: 0 };
  const variants: Record<string, ScenarioVariant[]> = {};

  for (const run of runs) {
    const { scenario, way } = parseVariantName(run.scenario);
    if (way !== undefined) {
      const reference = runKey(run, scenario);
      (variants[reference] ??= []).push({ way, key: runKey(run), status: run.status, ...filledListsOf(run, ['cutWaySteps']) });
      summary.variants += 1;
    }
    byScenario[runKey(run)] = {
      status: run.status,
      durationMs: run.durationMs,
      ...(run.traceId !== undefined ? { traceId: run.traceId } : {}),
      ...(run.notStarted === true ? { notStarted: true as const } : {}),
      ...(run.sequence !== undefined ? { sequence: run.sequence } : {}),
      ...filledListsOf(run, LISTS_KEPT_WHEN_FILLED),
      ...(run.unverifiedCalls !== undefined ? { unverifiedCalls: run.unverifiedCalls } : {}),
      ...(run.outboundCalls !== undefined ? { outboundCalls: run.outboundCalls } : {}),
      ...(run.staticCalls && run.staticCalls.length > 0 ? { staticCalls: run.staticCalls } : {}),
      ...(run.observed !== undefined ? { observed: run.observed } : {}),
      ...(run.observedEffects && run.observedEffects.length > 0 ? { observedEffects: run.observedEffects } : {}),
      ...(run.seededStates && run.seededStates.length > 0 ? { seededStates: run.seededStates } : {}),
      ...(run.consumedQueries && run.consumedQueries.length > 0 ? { consumedQueries: run.consumedQueries } : {}),
      ...(run.receivedEvents && run.receivedEvents.length > 0 ? { receivedEvents: run.receivedEvents } : {}),
      ...(run.sentMessages && run.sentMessages.length > 0 ? { sentMessages: run.sentMessages } : {}),
      ...(run.requests && run.requests.length > 0 ? { requests: run.requests } : {}),
      ...(run.sutCalls && run.sutCalls.length > 0 ? { sutCalls: run.sutCalls } : {}),
      ...(run.replay && run.replay.length > 0 ? { replay: replays.view(run.replay) } : {}),
    };
    if (run.replay && run.replay.length > 0) replayed = true;
    summary.total += 1;
    summary.durationMs += run.durationMs;
    if (run.status === 'passed') summary.passed += 1;
    else if (run.status === 'failed') summary.failed += 1;
    else if (run.status === 'pending') summary.pending += 1;
    else if (run.status === 'skipped') summary.skipped += 1;
    else summary.other += 1;
  }

  const end = latestEndOf(runs);
  const stacks = [...new Set(runs.flatMap((run) => (run.stack === undefined ? [] : [run.stack])))];
  return {
    summary: { ...summary, ...(end === undefined ? {} : { endedAt: end }), scenarios: scenarioTally(runs), ...(runs.some((run) => run.notStrict === true) ? { notStrict: true as const } : {}), ...(runs.some((run) => run.playedOutsideRun === true) ? { playedOutsideRun: true as const } : {}) },
    byScenario,
    ...(runs.some((run) => run.sutCallsUnrecorded === true) ? { sutCallsUnrecorded: true as const } : {}),
    ...(stacks.length > 0 ? { stacks } : {}),
    ...shareOfTheSuiteOf(runs, summary.total - summary.variants),
    ...(summary.variants > 0 ? { variants } : {}),
    ...(replayed ? { replayAssets: replays.assetTable(), replayNodes: replays.nodeTable() } : {}),
  };
}
