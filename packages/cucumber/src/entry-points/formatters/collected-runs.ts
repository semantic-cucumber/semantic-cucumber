import type * as messages from '@cucumber/messages';
import type { RunFilter } from '../../configuration/project/run-stacks';
import type { SuitePlayed } from '../../configuration/project/run-filter';
import { runKey, type ScenarioRun, type ScenarioStatus } from '../../model/facts/run/execution';
import type { ActRecord, AnsweredAct, ScopedAct } from '../../model/facts/run/observed-run';
import { failedHooksOf, stepOutcomes, type Attempt } from '../../model/facts/run/step-outcomes';
import type { executionLog as theExecutionLog } from '../../runtime/observation/execution-log';
import { effectsJudgementLog } from '../../runtime/observation/closing/effects-judgement-log';
import { earlyEmptinessLog } from '../../runtime/observation/closing/early-emptiness-log';
import { unmockedQueriesLog } from '../../runtime/observation/closing/unmocked-queries-log';
import { unobservedLog } from '../../runtime/observation/closing/unobserved-log';
import { landmarksLog } from '../../runtime/replay/landmarks-log';
import { pageScopesLog } from '../../runtime/replay/page-scopes-log';
import { identityOf, type ScenarioIdentity } from '../../vocabulary/scenario-identity';
import { snapshotCutSteps, snapshotRefusals } from '../../runtime/front/refusal-log';

type ExecutionLog = typeof theExecutionLog;
type Exchange = ReturnType<ExecutionLog['snapshotRequests']>[number]['exchange'];

/** What Cucumber holds of a scenario's attempt, as much as its run is written from. */
export type CollectedAttempt = Parameters<typeof identityOf>[0] &
  Attempt & {
    readonly testCase: { readonly id: string };
    readonly pickle: { readonly tags: readonly { readonly name: string }[] };
    readonly worstTestStepResult: { readonly status: messages.TestStepResultStatus };
  };

/** What the whole process shares: when it ended, the variables `run` started it with. */
export interface RunContext {
  readonly startOf?: (testCaseId: string) => number | undefined;
  readonly endedAt: number;
  readonly stack?: string;
  readonly filter?: RunFilter;
  readonly suitePlayed?: SuitePlayed;
  readonly markMigrated?: (tags: readonly string[]) => { readonly tags: string; readonly marked: boolean };
  readonly sutCallsUnrecorded: boolean;
  readonly notStrict?: true;
  readonly playedOutsideRun?: true;
}

/** What the log recorded, indexed: by scenario, and by trace for what the application's side recorded. */
export interface IndexedRecords {
  readonly byScenario: ReadonlyMap<string, Readonly<Record<string, unknown>>>;
  readonly notMigrated: ReadonlyMap<string, unknown>;
  readonly traces: ReadonlyMap<string, string>;
  readonly requests: ReadonlyMap<string, readonly Exchange[]>;
  readonly acts: ReadonlyMap<string, readonly ActRecord[]>;
  readonly scopedActs: ReadonlyMap<string, readonly ScopedAct[]>;
  readonly answeredActs: ReadonlyMap<string, readonly AnsweredAct[]>;
}

interface ScenarioField {
  readonly field: keyof ScenarioRun;
  readonly records: (log: ExecutionLog) => readonly (ScenarioIdentity & object)[];
  readonly value: string;
  /** A reading that saw nothing is a fact (no call, no act before): kept, unlike a list nothing filled. */
  readonly keepEmpty: boolean;
}

const SCENARIO_FIELDS: readonly ScenarioField[] = [
  { field: 'silentEffects', records: (log) => log.snapshotWarnings(), value: 'effects', keepEmpty: false },
  { field: 'otherReactions', records: (log) => log.snapshotOtherReactions(), value: 'effects', keepEmpty: false },
  { field: 'observedEffects', records: (log) => log.snapshotObserved(), value: 'effects', keepEmpty: false },
  { field: 'screenReads', records: (log) => log.snapshotScreenReads(), value: 'effects', keepEmpty: false },
  { field: 'measuredUnchanged', records: (log) => log.snapshotUnchanged(), value: 'systems', keepEmpty: false },
  { field: 'uncalledStubs', records: (log) => log.snapshotUncalled(), value: 'stubs', keepEmpty: false },
  { field: 'outages', records: (log) => log.snapshotOutages(), value: 'outages', keepEmpty: false },
  { field: 'undeclaredTables', records: (log) => log.snapshotUndeclaredTables(), value: 'tables', keepEmpty: false },
  { field: 'undeclaredCalls', records: (log) => log.snapshotUndeclaredCalls(), value: 'calls', keepEmpty: false },
  { field: 'unverifiedCalls', records: (log) => log.snapshotUndeclaredCalls(), value: 'unverified', keepEmpty: true },
  { field: 'outboundCalls', records: (log) => log.snapshotOutboundCalls(), value: 'calls', keepEmpty: true },
  { field: 'staticCalls', records: (log) => log.snapshotStaticCalls(), value: 'calls', keepEmpty: true },
  { field: 'unmockedQueries', records: () => unmockedQueriesLog.snapshot(), value: 'queries', keepEmpty: false },
  { field: 'earlyEmptiness', records: () => earlyEmptinessLog.snapshot(), value: 'steps', keepEmpty: false },
  { field: 'observed', records: (log) => log.snapshotStepObservations(), value: 'observed', keepEmpty: true },
  { field: 'stubsOfTheActBefore', records: (log) => log.snapshotActBefore(), value: 'stubs', keepEmpty: true },
  { field: 'sutCalls', records: (log) => log.snapshotSutCalls(), value: 'calls', keepEmpty: false },
  { field: 'seededStates', records: (log) => log.snapshotSeeded(), value: 'states', keepEmpty: false },
  { field: 'consumedQueries', records: (log) => log.snapshotConsumed(), value: 'queries', keepEmpty: false },
  { field: 'receivedEvents', records: (log) => log.snapshotReceived(), value: 'events', keepEmpty: false },
  { field: 'effectsNotJudged', records: () => effectsJudgementLog.snapshot(), value: 'reason', keepEmpty: true },
  { field: 'sentMessages', records: (log) => log.snapshotSentMessages(), value: 'sent', keepEmpty: false },
  { field: 'replay', records: (log) => log.snapshotReplay(), value: 'keyframes', keepEmpty: false },
  { field: 'landmarks', records: () => landmarksLog.snapshot(), value: 'landmarks', keepEmpty: false },
  { field: 'pageScopes', records: () => pageScopesLog.snapshot(), value: 'pageScopes', keepEmpty: false },
  { field: 'unobserved', records: () => unobservedLog.snapshot(), value: 'unobserved', keepEmpty: false },
  { field: 'refusal', records: () => snapshotRefusals(), value: 'refusal', keepEmpty: true },
  { field: 'cutWaySteps', records: () => snapshotCutSteps(), value: 'cutWaySteps', keepEmpty: false },
];

export function indexedRecordsOf(log: ExecutionLog): IndexedRecords {
  return {
    byScenario: fieldsByScenario(log),
    notMigrated: new Map(log.snapshot().filter((record) => record.inherited === true).map((record) => [runKey(record), record.effects])),
    traces: new Map(log.snapshotTrace().map((record) => [runKey(record), record.traceId])),
    requests: groupedByTrace(log.snapshotRequests(), ({ exchange }) => exchange),
    acts: actsByTrace(log.snapshotActs()),
    scopedActs: groupedByTrace(log.snapshotScopedActs(), ({ traceId: _traceId, ...act }) => act),
    answeredActs: groupedByTrace(log.snapshotAnsweredActs(), ({ traceId: _traceId, ...act }) => act),
  };
}

export function scenarioRunOf(attempt: CollectedAttempt, records: IndexedRecords, context: RunContext): ScenarioRun {
  const identity = identityOf(attempt);
  const key = runKey(identity);
  const traceId = records.traces.get(key);
  const effectsWhileNotMigrated = records.notMigrated.get(key);
  const status = attempt.worstTestStepResult.status;
  const failedHooks = failedHooksOf(attempt, statusOf);
  const startedAt = context.startOf?.(attempt.testCase.id);
  return {
    ...identity,
    status: statusOf(status),
    durationMs: durationOf(attempt.stepResults),
    ...(startedAt === undefined ? {} : { startedAt }),
    endedAt: context.endedAt,
    ...(traceId !== undefined ? { traceId } : {}),
    ...records.byScenario.get(key),
    ...(effectsWhileNotMigrated !== undefined ? { movedWhileNotMigrated: true as const, effectsWhileNotMigrated } : {}),
    ...(context.sutCallsUnrecorded ? { sutCallsUnrecorded: true as const } : {}),
    ...(context.notStrict === true ? { notStrict: true as const } : {}),
    ...(context.playedOutsideRun === true ? { playedOutsideRun: true as const } : {}),
    ...(traceId === undefined ? {} : joinedByTrace(traceId, records)),
    ...(context.stack !== undefined && context.stack !== '' ? { stack: context.stack } : {}),
    ...(context.filter !== undefined ? { filter: context.filter } : {}),
    ...(context.suitePlayed !== undefined ? { suitePlayed: context.suitePlayed } : {}),
    ...(neverStarted(attempt.stepResults) ? { notStarted: true as const } : {}),
    ...(context.markMigrated !== undefined ? { migration: context.markMigrated(attempt.pickle.tags.map((tag) => tag.name)) } : {}),
    // A scenario that passed passed each of its steps: only the others say which step broke.
    ...(status !== 'PASSED' ? { steps: stepOutcomes(attempt, statusOf) } : {}),
    ...(failedHooks.length > 0 ? { failedHooks } : {}),
  } as ScenarioRun;
}

/**
 * The runs as the log alone tells them, without Cucumber's attempts: a scenario's last status and what it observed. What
 * the console says without the report is judged on them, by the rules the run's summary applies to the report's runs.
 */
export function loggedRunsOf(
  log: ExecutionLog,
): (Omit<Partial<ScenarioRun>, 'status'> & Pick<ScenarioRun, 'feature' | 'line' | 'scenario'> & { readonly status: string })[] {
  const { byScenario } = indexedRecordsOf(log);
  return log
    .snapshotOutcomes()
    .map((outcome) => ({ ...byScenario.get(runKey(outcome)), feature: outcome.feature, line: outcome.line, scenario: outcome.scenario, status: outcome.status }));
}

export function statusOf(status: messages.TestStepResultStatus): ScenarioStatus {
  return status.toLowerCase() as ScenarioStatus;
}

function fieldsByScenario(log: ExecutionLog): Map<string, Record<string, unknown>> {
  const byScenario = new Map<string, Record<string, unknown>>();
  for (const { field, records, value, keepEmpty } of SCENARIO_FIELDS) {
    for (const record of records(log)) {
      const key = runKey(record);
      const fields = byScenario.get(key) ?? {};
      const kept = (record as Record<string, unknown>)[value];
      if ((keepEmpty && kept !== undefined) || (Array.isArray(kept) && kept.length > 0)) fields[field] = kept;
      else delete fields[field];
      byScenario.set(key, fields);
    }
  }
  return byScenario;
}

function joinedByTrace(traceId: string, records: IndexedRecords): Partial<ScenarioRun> {
  const requests = records.requests.get(traceId) ?? [];
  const acts = records.acts.get(traceId) ?? [];
  const scopedActs = records.scopedActs.get(traceId) ?? [];
  const answeredActs = records.answeredActs.get(traceId) ?? [];
  return {
    ...(requests.length > 0 ? { requests } : {}),
    ...(acts.length > 0 ? { acts } : {}),
    ...(scopedActs.length > 0 ? { scopedActs } : {}),
    ...(answeredActs.length > 0 ? { answeredActs } : {}),
  } as Partial<ScenarioRun>;
}

function groupedByTrace<Recorded extends { readonly traceId: string }, Kept>(recorded: readonly Recorded[], kept: (record: Recorded) => Kept): Map<string, Kept[]> {
  const byTrace = new Map<string, Kept[]>();
  for (const record of recorded) byTrace.set(record.traceId, [...(byTrace.get(record.traceId) ?? []), kept(record)]);
  return byTrace;
}

// One record per (actor, state) and run.
function actsByTrace(recorded: readonly (ActRecord & { readonly traceId: string })[]): Map<string, ActRecord[]> {
  const byTrace = new Map<string, ActRecord[]>();
  for (const { traceId, ...act } of recorded) {
    const known = byTrace.get(traceId) ?? [];
    if (!known.some((other) => sameActState(other, act))) known.push(act);
    byTrace.set(traceId, known);
  }
  return byTrace;
}

function sameActState(a: ActRecord, b: ActRecord): boolean {
  return a.actor === b.actor && a.authenticated === b.authenticated && a.invalid === b.invalid;
}

/**
 * Cucumber never started the scenario: every result is skipped and none took any time, its hooks included. A scenario a
 * hook of the project skips was started: that hook ran, and took its time.
 */
function neverStarted(stepResults: Readonly<Record<string, messages.TestStepResult>>): boolean {
  const results = Object.values(stepResults);
  return results.length > 0 && results.every((result) => result.status === 'SKIPPED' && (result.duration?.seconds ?? 0) === 0 && (result.duration?.nanos ?? 0) === 0);
}

function durationOf(stepResults: Readonly<Record<string, messages.TestStepResult>>): number {
  return Object.values(stepResults).reduce((total, result) => {
    const { seconds = 0, nanos = 0 } = result.duration ?? {};
    return total + seconds * 1000 + nanos / 1_000_000;
  }, 0);
}
