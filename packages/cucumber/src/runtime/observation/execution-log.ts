import { type ReplayAssets } from '@semantic-cucumber/system';
import { hasMoved, isComposite, sentOf, withoutSecrets } from '@semantic-cucumber/system/internal';
import type {
  CapturedExchange,
  ReplayKeyframe,
  ConsumedQuery,
  ObservedEffect,
  ReceivedEvent,
  SeededState,
  SilentEffect,
} from '../../model/facts/run/execution';
import { scenarioKey, type ScenarioIdentity } from '../../vocabulary/scenario-identity';
import type { ReceivedMessage } from '../systems/event-transport';
import type { ScreenRead } from '../fact-checks/screen-reads';
import type { ConsumedMovement, Movement } from './observation';
import { carriedEntriesOf, changeOf } from './effect-change';
import type { SutCall } from './touches/sut-calls';
import { sentKeyOf } from './touches/sent-messages';
import type { AnsweredAct, ScopedAct, OutageMet, SentMessage, OperationCalls, UndeclaredCall, StaticCall, ObservedScenario, UndeclaredTable, ActRecord, UnverifiedCalls } from '../../model/facts/run/observed-run';

/**
 * The in-process channel carrying a run's effects to the report. Projected to serialisable data (strings, never the
 * live observable) so the formatter reads it without importing a system instance: only a type crosses the boundary.
 * A singleton because the observation already is one (`currentObservation`): one run, one process.
 */
export interface ScenarioSilentEffects extends ScenarioIdentity {
  readonly effects: readonly SilentEffect[];
  /** Played by former bodies: their checks are invisible to the observation. */
  readonly inherited?: true;
}

export interface ScenarioUnchangedSystems extends ScenarioIdentity {
  readonly systems: readonly string[];
}

/** The application routes a scenario called while its `When` steps ran, by whatever client. */
export interface ScenarioSutCalls extends ScenarioIdentity {
  readonly calls: readonly SutCall[];
}

export interface ScenarioSentMessages extends ScenarioIdentity {
  readonly sent: readonly SentMessage[];
}

export interface ScenarioOutboundCalls extends ScenarioIdentity {
  readonly calls: readonly OperationCalls[];
}

export interface ScenarioStaticCalls extends ScenarioIdentity {
  readonly calls: readonly StaticCall[];
}

export interface ScenarioUndeclaredCalls extends ScenarioIdentity {
  readonly calls: readonly UndeclaredCall[];
  readonly unverified?: UnverifiedCalls;
}

export interface ScenarioUndeclaredTables extends ScenarioIdentity {
  readonly tables: readonly UndeclaredTable[];
}

export interface ScenarioStepObservation extends ScenarioIdentity {
  readonly observed: ObservedScenario;
}

/** The stubs a scenario posed that its act never called. */
export interface ScenarioUncalledStubs extends ScenarioIdentity {
  readonly stubs: readonly string[];
}

export interface ScenarioOutages extends ScenarioIdentity {
  readonly outages: readonly OutageMet[];
}

export interface ScenarioObservedEffects extends ScenarioIdentity {
  readonly effects: readonly ObservedEffect[];
}

export interface ScenarioSeededStates extends ScenarioIdentity {
  readonly states: readonly SeededState[];
}

/** What the mocked queries returned during the `When`: the other input. */
export interface ScenarioConsumedQueries extends ScenarioIdentity {
  readonly queries: readonly ConsumedQuery[];
}

/** With their real message on the wire. */
export interface ScenarioReceivedEvents extends ScenarioIdentity {
  readonly events: readonly ReceivedEvent[];
}

/** The key of its sequence. */
export interface ScenarioTraceId extends ScenarioIdentity {
  readonly traceId: string;
}

/**
 * Keyed by trace, not by scenario: the HTTP client only knows the current `traceId`, and the report already joins
 * trace to scenario, as for the sequence.
 */
export interface ScenarioRequest {
  readonly traceId: string;
  readonly exchange: CapturedExchange;
}

export interface ScenarioAct extends ActRecord {
  readonly traceId: string;
}

export interface ScenarioScopedAct extends ScopedAct {
  readonly traceId: string;
}

export interface ScenarioAnsweredAct extends AnsweredAct {
  readonly traceId: string;
}

/** The replay keyframes of a scenario. */
export interface ScenarioReplay extends ScenarioIdentity {
  readonly keyframes: readonly ReplayKeyframe[];
}

/** A report is not a dump. */
const MAX_SAMPLE_LENGTH = 2000;
export const MAX_SAMPLES = 20;

/**
 * On `globalThis` on purpose: tsup bundles each entry separately, so the formatter and the runtime each get their own
 * copy of this module in CJS, the runtime filling one and the formatter reading the other, empty. A global registry
 * shared through `Symbol.for` is the only point both copies see.
 */
const STORE = Symbol.for('@semantic-cucumber/execution-log');
const STORE_OBSERVED = Symbol.for('@semantic-cucumber/execution-log-observed');
const STORE_SCREEN_READS = Symbol.for('@semantic-cucumber/execution-log-screen-reads');
const STORE_OTHER_REACTIONS = Symbol.for('@semantic-cucumber/execution-log-other-reactions');
const STORE_SEEDED = Symbol.for('@semantic-cucumber/execution-log-seeded');
const STORE_UNCHANGED = Symbol.for('@semantic-cucumber/execution-log-unchanged');
const STORE_UNCALLED = Symbol.for('@semantic-cucumber/execution-log-uncalled');
const STORE_UNDECLARED_TABLES = Symbol.for('@semantic-cucumber/execution-log-undeclared-tables');
const STORE_UNDECLARED_CALLS = Symbol.for('@semantic-cucumber/execution-log-undeclared-calls');
const STORE_OUTBOUND_CALLS = Symbol.for('@semantic-cucumber/execution-log-outbound-calls');
const STORE_STATIC_CALLS = Symbol.for('@semantic-cucumber/execution-log-static-calls');
const STORE_STEP_OBSERVATIONS = Symbol.for('@semantic-cucumber/execution-log-step-observations');
const STORE_ACT_BEFORE = Symbol.for('@semantic-cucumber/execution-log-act-before');
const STORE_OUTAGES = Symbol.for('@semantic-cucumber/execution-log-outages');
const STORE_SUT_CALLS = Symbol.for('@semantic-cucumber/execution-log-sut-calls');
const STORE_SENT = Symbol.for('@semantic-cucumber/execution-log-sent');
const STORE_CONSUMED = Symbol.for('@semantic-cucumber/execution-log-consumed');
const STORE_RECEIVED = Symbol.for('@semantic-cucumber/execution-log-received');
const STORE_TRACE = Symbol.for('@semantic-cucumber/execution-log-trace');
const STORE_REQUESTS = Symbol.for('@semantic-cucumber/execution-log-requests');
const STORE_REPLAY = Symbol.for('@semantic-cucumber/execution-log-replay');
const STORE_ACTS = Symbol.for('@semantic-cucumber/execution-log-acts');
const STORE_SCOPED_ACTS = Symbol.for('@semantic-cucumber/execution-log-scoped-acts');
const STORE_ANSWERED_ACTS = Symbol.for('@semantic-cucumber/execution-log-answered-acts');
const STORE_LATE_ON_THE_BUS = Symbol.for('@semantic-cucumber/execution-log-late-on-the-bus');
const STORE_OUTCOMES = Symbol.for('@semantic-cucumber/execution-log-outcomes');

export interface ScenarioOutcome extends ScenarioIdentity {
  readonly status: string;
}

function outcomeRecords(): ScenarioOutcome[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_OUTCOMES] ??= [] as ScenarioOutcome[]) as ScenarioOutcome[];
}

function lateOnTheBusRecords(): ScenarioIdentity[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_LATE_ON_THE_BUS] ??= [] as ScenarioIdentity[]) as ScenarioIdentity[];
}

function answeredActRecords(): ScenarioAnsweredAct[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_ANSWERED_ACTS] ??= [] as ScenarioAnsweredAct[]) as ScenarioAnsweredAct[];
}

function scopedActRecords(): ScenarioScopedAct[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_SCOPED_ACTS] ??= [] as ScenarioScopedAct[]) as ScenarioScopedAct[];
}

function actRecords(): ScenarioAct[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_ACTS] ??= [] as ScenarioAct[]) as ScenarioAct[];
}
const STORE_REPLAY_ASSETS = Symbol.for('@semantic-cucumber/execution-log-replay-assets');
const STORE_SUT_CALLS_UNRECORDED = Symbol.for('@semantic-cucumber/execution-log-sut-calls-unrecorded');

function records(): ScenarioSilentEffects[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE] ??= [] as ScenarioSilentEffects[]) as ScenarioSilentEffects[];
}

function observedRecords(): ScenarioObservedEffects[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_OBSERVED] ??= [] as ScenarioObservedEffects[]) as ScenarioObservedEffects[];
}

function screenReadRecords(): ScenarioObservedEffects[] {
  return ((globalThis as Record<symbol, unknown>)[STORE_SCREEN_READS] ??= [] as ScenarioObservedEffects[]) as ScenarioObservedEffects[];
}

function otherReactionRecords(): ScenarioSilentEffects[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_OTHER_REACTIONS] ??= [] as ScenarioSilentEffects[]) as ScenarioSilentEffects[];
}

function sutCallRecords(): ScenarioSutCalls[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_SUT_CALLS] ??= [] as ScenarioSutCalls[]) as ScenarioSutCalls[];
}

function sentRecords(): ScenarioSentMessages[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_SENT] ??= [] as ScenarioSentMessages[]) as ScenarioSentMessages[];
}

function uncalledRecords(): ScenarioUncalledStubs[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_UNCALLED] ??= [] as ScenarioUncalledStubs[]) as ScenarioUncalledStubs[];
}

function undeclaredTableRecords(): ScenarioUndeclaredTables[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_UNDECLARED_TABLES] ??= [] as ScenarioUndeclaredTables[]) as ScenarioUndeclaredTables[];
}

function stepObservationRecords(): ScenarioStepObservation[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_STEP_OBSERVATIONS] ??= [] as ScenarioStepObservation[]) as ScenarioStepObservation[];
}

function outboundCallRecords(): ScenarioOutboundCalls[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_OUTBOUND_CALLS] ??= [] as ScenarioOutboundCalls[]) as ScenarioOutboundCalls[];
}

function staticCallRecords(): ScenarioStaticCalls[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_STATIC_CALLS] ??= [] as ScenarioStaticCalls[]) as ScenarioStaticCalls[];
}

function undeclaredCallRecords(): ScenarioUndeclaredCalls[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_UNDECLARED_CALLS] ??= [] as ScenarioUndeclaredCalls[]) as ScenarioUndeclaredCalls[];
}

function actBeforeRecords(): ScenarioUncalledStubs[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_ACT_BEFORE] ??= [] as ScenarioUncalledStubs[]) as ScenarioUncalledStubs[];
}

function outageRecords(): ScenarioOutages[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_OUTAGES] ??= [] as ScenarioOutages[]) as ScenarioOutages[];
}

function unchangedRecords(): ScenarioUnchangedSystems[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_UNCHANGED] ??= [] as ScenarioUnchangedSystems[]) as ScenarioUnchangedSystems[];
}

function seededRecords(): ScenarioSeededStates[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_SEEDED] ??= [] as ScenarioSeededStates[]) as ScenarioSeededStates[];
}

function consumedRecords(): ScenarioConsumedQueries[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_CONSUMED] ??= [] as ScenarioConsumedQueries[]) as ScenarioConsumedQueries[];
}

function receivedRecords(): ScenarioReceivedEvents[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_RECEIVED] ??= [] as ScenarioReceivedEvents[]) as ScenarioReceivedEvents[];
}

function traceRecords(): ScenarioTraceId[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_TRACE] ??= [] as ScenarioTraceId[]) as ScenarioTraceId[];
}

function requestRecords(): ScenarioRequest[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_REQUESTS] ??= [] as ScenarioRequest[]) as ScenarioRequest[];
}

function replayRecords(): ScenarioReplay[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE_REPLAY] ??= [] as ScenarioReplay[]) as ScenarioReplay[];
}

// The stores kept by trace need no forgetting: each attempt draws a trace of its own.
function perScenarioStores(): ScenarioIdentity[][] {
  return [
    records(),
    observedRecords(),
    screenReadRecords(),
    otherReactionRecords(),
    unchangedRecords(),
    uncalledRecords(),
    undeclaredTableRecords(),
    undeclaredCallRecords(),
    outboundCallRecords(),
    staticCallRecords(),
    stepObservationRecords(),
    actBeforeRecords(),
    outageRecords(),
    sutCallRecords(),
    sentRecords(),
    seededRecords(),
    consumedRecords(),
    receivedRecords(),
    traceRecords(),
    replayRecords(),
    lateOnTheBusRecords(),
    outcomeRecords(),
  ];
}

class ExecutionLog {
  record(scenario: ScenarioIdentity, movements: readonly Movement[], inherited = false): void {
    const effects = movements.flatMap((movement) => projectMovement(movement));
    if (effects.length > 0) records().push({ ...scenario, effects, ...(inherited ? { inherited: true as const } : {}) });
  }

  recordObserved(scenario: ScenarioIdentity, movements: readonly Movement[]): void {
    const effects = movements.flatMap((movement) => projectMovement(movement));
    if (effects.length > 0) observedRecords().push({ ...scenario, effects });
  }

  recordScreenReads(scenario: ScenarioIdentity, reads: readonly ScreenRead[]): void {
    const effects = reads.flatMap((read) => projectMovement(read).map((effect) => ({ ...effect, step: read.step })));
    if (effects.length > 0) screenReadRecords().push({ ...scenario, effects });
  }

  /** What no phrase checked in a scenario an event triggered: another reaction of the event, never blamed. */
  recordOtherReactions(scenario: ScenarioIdentity, movements: readonly Movement[]): void {
    const effects = movements.flatMap((movement) => projectMovement(movement));
    if (effects.length > 0) otherReactionRecords().push({ ...scenario, effects });
  }

  recordSutCalls(scenario: ScenarioIdentity, calls: readonly SutCall[]): void {
    if (calls.length > 0) sutCallRecords().push({ ...scenario, calls: [...calls] });
  }

  recordSentMessages(scenario: ScenarioIdentity, sent: readonly SentMessage[]): void {
    if (sent.length > 0) sentRecords().push({ ...scenario, sent: [...sent] });
  }

  recordUncalled(scenario: ScenarioIdentity, stubs: readonly string[]): void {
    if (stubs.length > 0) uncalledRecords().push({ ...scenario, stubs: [...stubs] });
  }

  recordUndeclaredTables(scenario: ScenarioIdentity, tables: readonly UndeclaredTable[]): void {
    if (tables.length > 0) undeclaredTableRecords().push({ ...scenario, tables: [...tables] });
  }

  recordUndeclaredCalls(scenario: ScenarioIdentity, calls: readonly UndeclaredCall[], unverified?: UnverifiedCalls): void {
    if (calls.length > 0 || unverified !== undefined) undeclaredCallRecords().push({ ...scenario, calls: [...calls], ...(unverified ? { unverified } : {}) });
  }

  /** Kept even empty: a journal read that saw no call is a fact, unlike a run that could not tell (d20). */
  recordOutboundCalls(scenario: ScenarioIdentity, calls: readonly OperationCalls[]): void {
    outboundCallRecords().push({ ...scenario, calls: [...calls] });
  }

  recordStaticCalls(scenario: ScenarioIdentity, calls: readonly StaticCall[]): void {
    staticCallRecords().push({ ...scenario, calls: [...calls] });
  }

  recordStepObservation(scenario: ScenarioIdentity, observed: ObservedScenario): void {
    stepObservationRecords().push({ ...scenario, observed });
  }

  /** Kept even empty: an event with no act before it is a fact, unlike a run that could not tell. */
  recordActBefore(scenario: ScenarioIdentity, stubs: readonly string[]): void {
    actBeforeRecords().push({ ...scenario, stubs: [...stubs] });
  }

  recordOutages(scenario: ScenarioIdentity, outages: readonly OutageMet[]): void {
    outageRecords().push({ ...scenario, outages: [...outages] });
  }

  recordUnchanged(scenario: ScenarioIdentity, systems: readonly string[]): void {
    if (systems.length > 0) unchangedRecords().push({ ...scenario, systems: [...systems] });
  }

  recordSeeded(scenario: ScenarioIdentity, movements: readonly Movement[]): void {
    const states = movements.flatMap((movement) => projectMovement(movement));
    if (states.length > 0) seededRecords().push({ ...scenario, states });
  }

  recordConsumed(scenario: ScenarioIdentity, movements: readonly ConsumedMovement[]): void {
    const queries = movements.flatMap((movement) =>
      projectMovement(movement).map((query) => (movement.kind === 'command' ? { ...query, kind: movement.kind } : query)),
    );
    if (queries.length > 0) consumedRecords().push({ ...scenario, queries });
  }

  /** Grouped by id: an event published twice joins its messages under one entry. */
  recordReceivedEvents(scenario: ScenarioIdentity, received: readonly ReceivedMessage[]): void {
    if (received.length === 0) return;
    const byId = new Map<string, { samples: string[]; contents: string[] }>();
    for (const one of received) {
      const event = byId.get(one.id) ?? { samples: [], contents: [] };
      event.samples.push(sampleOf(one.message));
      event.contents.push(sampleOf(one.payload));
      byId.set(one.id, event);
    }
    const events: ReceivedEvent[] = [...byId].map(([id, { samples, contents }]) => ({ id, samples, contents }));
    receivedRecords().push({ ...scenario, events });
  }

  /**
   * Under `--retry` a scenario is played again under the same identity: what a discarded attempt recorded would be read
   * as the last one's, a stub it never called reported on a scenario that passed.
   */
  beginAttempt(scenario: ScenarioIdentity, traceId: string): void {
    const key = scenarioKey(scenario.feature, scenario.line, scenario.scenario);
    for (const store of perScenarioStores()) {
      const kept = store.filter((record) => scenarioKey(record.feature, record.line, record.scenario) !== key);
      store.splice(0, store.length, ...kept);
    }
    this.recordTraceId(scenario, traceId);
  }

  recordTraceId(scenario: ScenarioIdentity, traceId: string): void {
    traceRecords().push({ ...scenario, traceId });
  }

  /** Body and response are serialised and bounded here, at the report's boundary. */
  recordRequest(traceId: string, method: string, path: string, requestBody: unknown, response: unknown): void {
    const exchange: CapturedExchange = {
      method,
      path,
      ...(requestBody !== undefined ? { request: sampleOf(requestBody) } : {}),
      ...(response !== undefined ? { response: sampleOf(response) } : {}),
    };
    requestRecords().push({ traceId, exchange });
  }

  recordAct(traceId: string, act: ActRecord): void {
    actRecords().push({ traceId, ...act });
  }

  recordScopedAct(traceId: string, act: ScopedAct): void {
    scopedActRecords().push({ traceId, ...act });
  }

  recordAnsweredAct(traceId: string, act: AnsweredAct): void {
    answeredActRecords().push({ traceId, ...act });
  }

  /** How an attempt ended, lowercase as the report says it: what the console judges its observation by, without a report. */
  recordOutcome(scenario: ScenarioIdentity, status: string): void {
    outcomeRecords().push({ feature: scenario.feature, line: scenario.line, scenario: scenario.scenario, status });
  }

  recordLateOnTheBus(scenario: ScenarioIdentity): void {
    lateOnTheBusRecords().push({ feature: scenario.feature, line: scenario.line, scenario: scenario.scenario });
  }

  recordReplay(scenario: ScenarioIdentity, keyframes: readonly ReplayKeyframe[]): void {
    if (keyframes.length > 0) replayRecords().push({ ...scenario, keyframes });
  }

  /** The assets every replay of the run shares — one store for the run, not one per scenario. */
  recordReplayAssets(assets: ReplayAssets): void {
    (globalThis as Record<symbol, unknown>)[STORE_REPLAY_ASSETS] = assets;
  }

  /** The infra gives no address of the application: its calls cannot be told from the others, none is recorded. */
  recordSutCallsUnrecorded(unrecorded: boolean): void {
    (globalThis as Record<symbol, unknown>)[STORE_SUT_CALLS_UNRECORDED] = unrecorded;
  }

  snapshotSutCallsUnrecorded(): boolean {
    return (globalThis as Record<symbol, unknown>)[STORE_SUT_CALLS_UNRECORDED] === true;
  }

  snapshot(): readonly ScenarioSilentEffects[] {
    return records();
  }

  /** What the report warns about: an inherited scenario's former steps may check what moved. */
  snapshotWarnings(): readonly ScenarioSilentEffects[] {
    return records().filter((record) => record.inherited !== true);
  }

  snapshotObserved(): readonly ScenarioObservedEffects[] {
    return observedRecords();
  }

  snapshotScreenReads(): readonly ScenarioObservedEffects[] {
    return screenReadRecords();
  }

  snapshotOtherReactions(): readonly ScenarioSilentEffects[] {
    return otherReactionRecords();
  }

  /** One record per scenario, what its steps sent joined once each — they are handed over step by step. */
  snapshotSentMessages(): readonly ScenarioSentMessages[] {
    const byScenario = new Map<string, ScenarioSentMessages>();
    for (const record of sentRecords()) {
      const key = `${record.feature}|${record.line}|${record.scenario}`;
      const known = byScenario.get(key)?.sent ?? [];
      const sent = new Map([...known, ...record.sent].map((message) => [sentKeyOf(message), message]));
      byScenario.set(key, { ...record, sent: [...sent.values()] });
    }
    return [...byScenario.values()];
  }

  /** One record per scenario, its `When` steps' calls joined once each — they are handed over step by step. */
  snapshotSutCalls(): readonly ScenarioSutCalls[] {
    const byScenario = new Map<string, ScenarioSutCalls>();
    for (const record of sutCallRecords()) {
      const key = `${record.feature}|${record.line}|${record.scenario}`;
      const known = byScenario.get(key)?.calls ?? [];
      const calls = new Map([...known, ...record.calls].map((call) => [`${call.method} ${call.path}`, call]));
      byScenario.set(key, { ...record, calls: [...calls.values()] });
    }
    return [...byScenario.values()];
  }

  snapshotUncalled(): readonly ScenarioUncalledStubs[] {
    return uncalledRecords();
  }

  snapshotUndeclaredTables(): readonly ScenarioUndeclaredTables[] {
    return undeclaredTableRecords();
  }

  snapshotUndeclaredCalls(): readonly ScenarioUndeclaredCalls[] {
    return undeclaredCallRecords();
  }

  snapshotOutboundCalls(): readonly ScenarioOutboundCalls[] {
    return outboundCallRecords();
  }

  snapshotStaticCalls(): readonly ScenarioStaticCalls[] {
    return staticCallRecords();
  }

  snapshotStepObservations(): readonly ScenarioStepObservation[] {
    return stepObservationRecords();
  }

  snapshotActBefore(): readonly ScenarioUncalledStubs[] {
    return actBeforeRecords();
  }

  snapshotOutages(): readonly ScenarioOutages[] {
    return outageRecords();
  }

  snapshotUnchanged(): readonly ScenarioUnchangedSystems[] {
    return unchangedRecords();
  }

  snapshotSeeded(): readonly ScenarioSeededStates[] {
    return seededRecords();
  }

  snapshotConsumed(): readonly ScenarioConsumedQueries[] {
    return consumedRecords();
  }

  snapshotReceived(): readonly ScenarioReceivedEvents[] {
    return receivedRecords();
  }

  snapshotTrace(): readonly ScenarioTraceId[] {
    return traceRecords();
  }

  snapshotRequests(): readonly ScenarioRequest[] {
    return requestRecords();
  }

  snapshotActs(): readonly ScenarioAct[] {
    return actRecords();
  }

  snapshotScopedActs(): readonly ScenarioScopedAct[] {
    return scopedActRecords();
  }

  snapshotAnsweredActs(): readonly ScenarioAnsweredAct[] {
    return answeredActRecords();
  }

  snapshotOutcomes(): readonly ScenarioOutcome[] {
    return outcomeRecords();
  }

  snapshotLateOnTheBus(): readonly ScenarioIdentity[] {
    return lateOnTheBusRecords();
  }

  snapshotReplay(): readonly ScenarioReplay[] {
    return replayRecords();
  }

  snapshotReplayAssets(): ReplayAssets | undefined {
    return (globalThis as Record<symbol, unknown>)[STORE_REPLAY_ASSETS] as ReplayAssets | undefined;
  }

  reset(): void {
    records().length = 0;
    observedRecords().length = 0;
    screenReadRecords().length = 0;
    otherReactionRecords().length = 0;
    unchangedRecords().length = 0;
    uncalledRecords().length = 0;
    undeclaredTableRecords().length = 0;
    undeclaredCallRecords().length = 0;
    outboundCallRecords().length = 0;
    staticCallRecords().length = 0;
    stepObservationRecords().length = 0;
    actBeforeRecords().length = 0;
    outageRecords().length = 0;
    sutCallRecords().length = 0;
    sentRecords().length = 0;
    seededRecords().length = 0;
    consumedRecords().length = 0;
    receivedRecords().length = 0;
    traceRecords().length = 0;
    requestRecords().length = 0;
    actRecords().length = 0;
    scopedActRecords().length = 0;
    answeredActRecords().length = 0;
    replayRecords().length = 0;
    lateOnTheBusRecords().length = 0;
    outcomeRecords().length = 0;
    delete (globalThis as Record<symbol, unknown>)[STORE_REPLAY_ASSETS];
    delete (globalThis as Record<symbol, unknown>)[STORE_SUT_CALLS_UNRECORDED];
  }
}

export const executionLog = new ExecutionLog();

/**
 * `backend:name`, without the operation. An operation exposes it (`Operation.systemKey`); a composite's name already
 * is it. Carried by every leaf so the sequence view and the box join on identity, not on a label.
 */
function systemKeyOf(system: Movement['system']): string {
  const identified = system as { systemKey?: string };
  return typeof identified.systemKey === 'string' ? identified.systemKey : system.name;
}

/** One entry per leaf of a composite. */
export function projectMovement(movement: Movement): SilentEffect[] {
  const effects = project(systemKeyOf(movement.system), movement.system.name, movement.system.name, movement.delta);

  // A DOM surface also carries a capture of what it showed, duck-typed like `isJournal`: a database or a bus has
  // no such method. Capture and description go on the first leaf, beside the payload, never the assertion.
  const capture = captureOf(movement.system);
  const description = descriptionOf(movement.system);
  if ((capture === undefined && description === undefined) || effects.length === 0) return effects;
  return effects.map((effect, index) =>
    index === 0 ? { ...effect, ...(capture !== undefined && { capture }), ...(description !== undefined && { description }) } : effect,
  );
}

function captureOf(system: Movement['system']): string | undefined {
  const capturing = system as { capture?: () => string | undefined };
  return typeof capturing.capture === 'function' ? capturing.capture() : undefined;
}

function descriptionOf(system: Movement['system']): string | undefined {
  const describing = system as { description?: () => string | undefined };
  return typeof describing.description === 'function' ? describing.description() : undefined;
}

/**
 * `label` is shown, `rawName` is the node's real name. A composite prefixes its parts with its own name
 * (`mail:outbox:orderConfirmation`); the label drops the repeated prefix (`mail:outbox → orderConfirmation`) while the real name lets
 * the next level shorten in turn.
 */
function project(rootKey: string, label: string, rawName: string, delta: unknown): SilentEffect[] {
  if (isComposite(delta)) {
    const prefix = `${rawName}:`;
    // Only leaves that moved: an empty facet is the effect of nothing, and a state
    // diff carries all of created/updated/removed — showing the empty ones would
    // drown the real one under « 0 entries ». The output side filters upstream;
    // here is where the input (seeded) and observed channels get the same honesty.
    return Object.entries(delta.byLeaf)
      .filter(([, leafDelta]) => hasMoved(leafDelta))
      .flatMap(([leaf, leafDelta]) => {
        const shorter = leaf.startsWith(prefix);
        const child = shorter ? `${label} → ${leaf.slice(prefix.length)}` : `${label} / ${leaf}`;
        return project(rootKey, child, leaf, leafDelta);
      });
  }

  // `system` is the shortened display label, `systemName` the leaf's real name it shortens, `systemKey` the root's canonical key.
  return [{ system: label, ...(label === rawName ? {} : { systemName: rawName }), systemKey: rootKey, change: changeOf(delta), samples: samplesOf(delta) }];
}

/** A journal's sent requests, or a state's created, updated and removed rows: the payload the view shows. */
function samplesOf(delta: unknown): string[] {
  const entries = sentOf(delta) ?? carriedEntriesOf(delta) ?? (Array.isArray(delta) ? delta : rowsOf(delta));

  return entries.slice(0, MAX_SAMPLES).map(sampleOf);
}

/** A single message, call or row as the run publishes it: without its secrets, then bounded. */
export function sampleOf(message: unknown): string {
  // Masked before it is bounded: a body cut mid-way is no longer read as JSON, and would keep its password.
  const published = withoutSecrets(message);
  if (typeof published === 'string') {
    return published.length > MAX_SAMPLE_LENGTH ? `${published.slice(0, MAX_SAMPLE_LENGTH)}…` : published;
  }
  // Capped field by field: truncating the whole serialisation cut a string mid-way and broke the JSON (a base64 PDF
  // in a body overflowed the limit).
  return safeStringify(capLongStrings(published));
}

/**
 * Keeps the JSON structure: a string that is itself JSON (a serialised request body) is descended into and re-encoded,
 * so an inner field (a PDF's base64) is trimmed without breaking the whole.
 */
function capLongStrings(value: unknown): unknown {
  if (typeof value === 'string') {
    const inner = asJsonObject(value);
    if (inner !== undefined) return JSON.stringify(capLongStrings(inner));
    return value.length > MAX_SAMPLE_LENGTH ? `${value.slice(0, MAX_SAMPLE_LENGTH)}…` : value;
  }
  if (Array.isArray(value)) return value.map(capLongStrings);
  // Rebuilding the object field by field drops its own serialization, as the masking of credential headers.
  if (hasOwnSerialization(value)) return capLongStrings(value.toJSON());
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, capLongStrings(v)]));
  }
  return value;
}

function hasOwnSerialization(value: unknown): value is { toJSON: () => unknown } {
  return value !== null && typeof value === 'object' && typeof (value as { toJSON?: unknown }).toJSON === 'function';
}

function asJsonObject(text: string): object | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed !== null && typeof parsed === 'object' ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function rowsOf(delta: unknown): unknown[] {
  if (typeof delta !== 'object' || delta === null) return [];

  const { created, updated, removed } = delta as {
    created?: unknown[];
    updated?: unknown[];
    removed?: unknown[];
  };
  if (!Array.isArray(created) && !Array.isArray(updated) && !Array.isArray(removed)) return [];

  return [...(created ?? []), ...(updated ?? []), ...(removed ?? [])];
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
