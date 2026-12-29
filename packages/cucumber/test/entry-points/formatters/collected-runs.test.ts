import { EventEmitter } from 'node:events';
import type * as messages from '@cucumber/messages';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ExecutionReportFormatter from '../../../src/entry-points/formatters/execution-report';
import { executionLog } from '../../../src/runtime/observation/execution-log';
import { forgetRefusalRecords, recordRefusal } from '../../../src/runtime/front/refusal-log';
import { landmarksLog } from '../../../src/runtime/replay/landmarks-log';
import { pageScopesLog } from '../../../src/runtime/replay/page-scopes-log';
import { unobservedLog } from '../../../src/runtime/observation/closing/unobserved-log';
import { unmockedQueriesLog } from '../../../src/runtime/observation/closing/unmocked-queries-log';
import { effectsJudgementLog } from '../../../src/runtime/observation/closing/effects-judgement-log';
import type { ScenarioRun } from '../../../src/model/facts/run/execution';
import { writeRunVariables } from '../../../src/configuration/project/run-variables';

const ENDED_AT = new Date('2026-11-03T10:00:00Z');
const clearRunVariables = () => writeRunVariables(process.env, { stack: undefined, filter: undefined, migration: undefined, waysPlayed: undefined });

const result = (status: string, seconds: number, message?: string) =>
  ({ status, duration: { seconds, nanos: 0 }, ...(message !== undefined ? { message } : {}) }) as unknown as messages.TestStepResult;

interface AttemptShape {
  readonly name: string;
  readonly line: number;
  readonly status?: string;
  readonly willBeRetried?: boolean;
  readonly tags?: readonly string[];
}

function attemptOf({ name, line, status = 'PASSED', willBeRetried = false, tags = [] }: AttemptShape) {
  return {
    willBeRetried,
    pickle: { uri: 'features\\ordering\\cancel.feature', name, location: { line }, tags: tags.map((tag) => ({ name: tag })), steps: [{ id: 'p1', text: 'the customer cancels' }] },
    testCase: { id: 'case-1', testSteps: [{ id: 't1', pickleStepId: 'p1' }] },
    stepResults: { t1: result(status, 2, status === 'FAILED' ? 'Expected 1 row' : undefined) },
    worstTestStepResult: { status },
  };
}

const cancel = { feature: 'features/ordering/cancel.feature', scenario: 'A customer cancels', line: 4 };
const refund = { feature: 'features/ordering/cancel.feature', scenario: 'A refund is paid', line: 9 };

/** `collectRuns`, as the formatter calls it at the end of a run, over the attempts Cucumber held. */
function collectedRuns(...attempts: ReturnType<typeof attemptOf>[]): ScenarioRun[] {
  return collectedRunsOfARun(undefined, ...attempts);
}

function collectedRunsOfARun(suitePlayed: ScenarioRun['suitePlayed'], ...attempts: ReturnType<typeof attemptOf>[]): ScenarioRun[] {
  const formatter = new ExecutionReportFormatter({
    eventBroadcaster: new EventEmitter(),
    eventDataCollector: { getTestCaseAttempts: () => attempts },
    cwd: process.cwd(),
    log: () => undefined,
    parsedArgvOptions: {},
    colorFns: {},
    snippetBuilder: {},
    stream: process.stdout,
    supportCodeLibrary: {},
    cleanup: async () => undefined,
  } as never);
  return (formatter as unknown as { collectRuns(suitePlayed: ScenarioRun['suitePlayed']): ScenarioRun[] }).collectRuns(suitePlayed);
}

const movement = (name: string, rows: readonly unknown[]) => ({ system: { name }, delta: rows }) as unknown as { readonly system: never; readonly delta: unknown };

beforeEach(() => {
  executionLog.reset();
  forgetRefusalRecords();
  landmarksLog.reset();
  pageScopesLog.reset();
  unmockedQueriesLog.reset();
  unobservedLog.reset();
  effectsJudgementLog.reset();
  vi.useFakeTimers();
  vi.setSystemTime(ENDED_AT);
  clearRunVariables();
  // Played by `run` unless a test says otherwise: a process started outside it marks every run it collects.
  writeRunVariables(process.env, { waysPlayed: true });
});

afterEach(() => {
  executionLog.reset();
  vi.useRealTimers();
  clearRunVariables();
});

describe('the runs a formatter collects at the end of a run', () => {
  it('says of a scenario nothing observed its identity, status, duration and end alone', () => {
    expect(collectedRuns(attemptOf({ name: 'A customer cancels', line: 4 }))).toEqual([
      { ...cancel, status: 'passed', durationMs: 2000, endedAt: ENDED_AT.getTime() },
    ]);
  });

  it('gives each scenario what the log recorded for it, and nothing recorded for another', () => {
    const calls = [{ method: 'POST', path: '/orders/o-1/cancel' }] as never[];
    executionLog.recordSutCalls(cancel, calls);
    executionLog.recordUncalled(cancel, ['carrier:createLabel']);
    executionLog.recordUncalled(refund, ['payments:refund']);
    executionLog.recordUnchanged(cancel, ['db:stock']);
    executionLog.recordUndeclaredTables(cancel, [{ table: 'audit' }] as never[]);
    executionLog.recordUndeclaredCalls(cancel, [{ route: 'GET /health' }] as never[]);
    executionLog.recordSentMessages(cancel, [{ topic: 'orders' }] as never[]);
    executionLog.recordOutages(cancel, [{ system: 'carrier' }] as never[]);
    executionLog.recordReplay(cancel, [{ at: 0 }] as never[]);

    const [first, second] = collectedRuns(attemptOf({ name: 'A customer cancels', line: 4 }), attemptOf({ name: 'A refund is paid', line: 9 }));

    expect(first).toMatchObject({
      sutCalls: calls,
      uncalledStubs: ['carrier:createLabel'],
      measuredUnchanged: ['db:stock'],
      undeclaredTables: [{ table: 'audit' }],
      undeclaredCalls: [{ route: 'GET /health' }],
      sentMessages: [{ topic: 'orders' }],
      outages: [{ system: 'carrier' }],
      replay: [{ at: 0 }],
    });
    expect(second).toEqual({ ...refund, status: 'passed', durationMs: 2000, endedAt: ENDED_AT.getTime(), uncalledStubs: ['payments:refund'] });
  });

  it('gives a scenario of a front the calls it observed without verifying them, and none undeclared', () => {
    const unverified = { authentication: [], duringLoading: [{ method: 'GET', path: '/flags', count: 2 }], afterOpening: [] };
    executionLog.recordUndeclaredCalls(cancel, [], unverified);

    const [first, second] = collectedRuns(attemptOf({ name: 'A customer cancels', line: 4 }), attemptOf({ name: 'A refund is paid', line: 9 }));

    expect([first?.unverifiedCalls, first?.undeclaredCalls, second && 'unverifiedCalls' in second]).toEqual([unverified, undefined, false]);
  });

  it('gives a scenario of a front the refusal its Then confirmed', () => {
    recordRefusal(cancel, { kind: 'forbidden', atOpening: true });

    const [first, second] = collectedRuns(attemptOf({ name: 'A customer cancels', line: 4 }), attemptOf({ name: 'A refund is paid', line: 9 }));

    expect(first?.refusal).toEqual({ kind: 'forbidden', atOpening: true });
    expect(second?.refusal).toBeUndefined();
  });

  it('gives a scenario what its state checks read on screen, apart from what changed', () => {
    executionLog.recordScreenReads(cancel, [{ ...movement('dom:account::addresses', [{ text: 'Delivery addresses' }]), step: 3 }]);

    const [run] = collectedRuns(attemptOf({ name: 'A customer cancels', line: 4 }));

    expect(run?.screenReads).toEqual(executionLog.snapshotScreenReads()[0]!.effects);
    expect([run?.screenReads?.[0]?.system, run?.screenReads?.[0]?.step]).toEqual(['dom:account::addresses', 3]);
    expect(run?.observedEffects).toBeUndefined();
  });

  it('gives a scenario the movements the log recorded for it, as the log projected them', () => {
    executionLog.record(cancel, [movement('db:orders', [{ id: 'o-1' }])]);
    executionLog.recordObserved(cancel, [movement('db:payments', [{ id: 'p-1' }])]);
    executionLog.recordOtherReactions(cancel, [movement('bus:mails', [{ to: 'ana' }])]);
    executionLog.recordSeeded(cancel, [movement('db:customers', [{ id: 'c-1' }])]);
    executionLog.recordConsumed(cancel, [{ ...movement('carrier:labels', [{ id: 'l-1' }]), kind: 'command' }] as never[]);
    executionLog.recordReceivedEvents(cancel, [{ id: 'OrderPaid', message: { id: 'o-1' }, payload: { id: 'o-1' } }] as never[]);

    const [run] = collectedRuns(attemptOf({ name: 'A customer cancels', line: 4 }));

    expect(run).toMatchObject({
      silentEffects: executionLog.snapshotWarnings()[0]!.effects,
      observedEffects: executionLog.snapshotObserved()[0]!.effects,
      otherReactions: executionLog.snapshotOtherReactions()[0]!.effects,
      seededStates: executionLog.snapshotSeeded()[0]!.states,
      consumedQueries: executionLog.snapshotConsumed()[0]!.queries,
      receivedEvents: executionLog.snapshotReceived()[0]!.events,
    });
  });

  it('tells the effects of a scenario not migrated yet apart, marked as moved, and never among its silent ones', () => {
    executionLog.record(cancel, [movement('db:orders', [{ id: 'o-1' }])], true);

    const [run] = collectedRuns(attemptOf({ name: 'A customer cancels', line: 4 }));

    expect(run).toMatchObject({ movedWhileNotMigrated: true, effectsWhileNotMigrated: executionLog.snapshot()[0]!.effects });
    expect(run).not.toHaveProperty('silentEffects');
  });

  it('keeps a reading that saw nothing — calls of the journal, static calls, the step observation, the stubs of the act before — and drops the other empty ones', () => {
    executionLog.recordOutboundCalls(cancel, []);
    executionLog.recordStaticCalls(cancel, []);
    executionLog.recordStepObservation(cancel, { steps: [] } as never);
    executionLog.recordActBefore(cancel, []);
    executionLog.recordOutages(cancel, []);

    const [run] = collectedRuns(attemptOf({ name: 'A customer cancels', line: 4 }));

    expect(run).toMatchObject({ outboundCalls: [], staticCalls: [], observed: { steps: [] }, stubsOfTheActBefore: [] });
    expect(run).not.toHaveProperty('outages');
  });

  it('joins to a scenario, by its trace, the requests it sent and the acts it played, each actor state once', () => {
    executionLog.recordTraceId(cancel, 'trace-1');
    executionLog.recordRequest('trace-1', 'POST', '/orders/o-1/cancel', { reason: 'late' }, { status: 200 });
    executionLog.recordRequest('trace-2', 'GET', '/elsewhere', undefined, undefined);
    executionLog.recordAct('trace-1', { actor: 'Ana', authenticated: true, invalid: false } as never);
    executionLog.recordAct('trace-1', { actor: 'Ana', authenticated: true, invalid: false } as never);
    executionLog.recordAct('trace-1', { actor: 'Ana', authenticated: false, invalid: false } as never);
    executionLog.recordScopedAct('trace-1', { actor: 'Ana', scope: 'the head office' } as never);

    const [run] = collectedRuns(attemptOf({ name: 'A customer cancels', line: 4 }));

    expect(run).toMatchObject({
      traceId: 'trace-1',
      requests: [{ method: 'POST', path: '/orders/o-1/cancel', request: '{"reason":"late"}', response: '{"status":200}' }],
      acts: [
        { actor: 'Ana', authenticated: true, invalid: false },
        { actor: 'Ana', authenticated: false, invalid: false },
      ],
      scopedActs: [{ actor: 'Ana', scope: 'the head office' }],
    });
  });

  it('joins to a scenario, by its trace, the code each of its acts got, in the order they ran', () => {
    executionLog.recordTraceId(cancel, 'trace-1');
    executionLog.recordAnsweredAct('trace-1', { useCase: 'signIn', status: 200 });
    executionLog.recordAnsweredAct('trace-2', { useCase: 'elsewhere', status: 500 });
    executionLog.recordAnsweredAct('trace-1', { useCase: 'cancelOrder', status: 409 });

    const [run] = collectedRuns(attemptOf({ name: 'A customer cancels', line: 4 }));

    expect(run?.answeredActs).toEqual([
      { useCase: 'signIn', status: 200 },
      { useCase: 'cancelOrder', status: 409 },
    ]);
  });

  it('counts only the last attempt of a scenario played again, and says the steps of one that did not pass', () => {
    const runs = collectedRuns(
      attemptOf({ name: 'A customer cancels', line: 4, status: 'FAILED', willBeRetried: true }),
      attemptOf({ name: 'A customer cancels', line: 4, status: 'FAILED' }),
    );

    expect(runs).toEqual([
      { ...cancel, status: 'failed', durationMs: 2000, endedAt: ENDED_AT.getTime(), steps: [{ text: 'the customer cancels', status: 'failed', message: 'Expected 1 row' }] },
    ]);
  });

  it("keeps nothing a scenario's discarded attempt observed: the run of its last attempt says what that one met", () => {
    executionLog.beginAttempt(cancel, 'trace-1');
    executionLog.recordUncalled(cancel, ['carrier:createLabel']);
    executionLog.record(cancel, [movement('db:orders', [{ id: 'o-1' }])]);
    executionLog.recordSutCalls(cancel, [{ method: 'POST', path: '/attempt-1' }] as never[]);
    executionLog.beginAttempt(cancel, 'trace-2');
    executionLog.recordSutCalls(cancel, [{ method: 'POST', path: '/attempt-2' }] as never[]);

    const runs = collectedRuns(
      attemptOf({ name: 'A customer cancels', line: 4, status: 'FAILED', willBeRetried: true }),
      attemptOf({ name: 'A customer cancels', line: 4 }),
    );

    expect(runs).toEqual([
      { ...cancel, status: 'passed', durationMs: 2000, endedAt: ENDED_AT.getTime(), traceId: 'trace-2', sutCalls: [{ method: 'POST', path: '/attempt-2' }] },
    ]);
  });

  it('the run of a scenario played again says only what its last attempt met on the page and at its closing', () => {
    const landmark = (url: string) => [{ step: 1, locator: { role: 'button', name: 'Cancel' }, url }] as never[];
    executionLog.beginAttempt(cancel, 'trace-1');
    recordRefusal(cancel, { kind: 'forbidden' });
    landmarksLog.record(cancel, landmark('/orders/attempt-1'));
    pageScopesLog.record(cancel, [{ route: '/orders', wholeScreen: true }]);
    unmockedQueriesLog.record(cancel, [{ operation: 'carrier:createLabel', method: 'POST', path: '/labels', count: 1, samples: [] }]);
    effectsJudgementLog.record(cancel, 'noAct');
    executionLog.beginAttempt(cancel, 'trace-2');
    landmarksLog.record(cancel, landmark('/orders/attempt-2'));

    const runs = collectedRuns(
      attemptOf({ name: 'A customer cancels', line: 4, status: 'FAILED', willBeRetried: true }),
      attemptOf({ name: 'A customer cancels', line: 4 }),
    );

    expect(runs).toEqual([{ ...cancel, status: 'passed', durationMs: 2000, endedAt: ENDED_AT.getTime(), traceId: 'trace-2', landmarks: landmark('/orders/attempt-2') }]);
  });

  it('the run of a scenario says each system it could not see, and nothing of an attempt played again', () => {
    executionLog.beginAttempt(refund, 'trace-1');
    unobservedLog.record(refund, [{ reason: 'channelRefused', system: 'ws:live', cause: 'refused (401)' }]);
    unobservedLog.record(refund, [{ reason: 'busLate', system: 'default', waitedMs: 500 }]);
    executionLog.beginAttempt(cancel, 'trace-2');
    unobservedLog.record(cancel, [{ reason: 'busLate', system: 'default', waitedMs: 500 }]);
    executionLog.beginAttempt(cancel, 'trace-3');

    const [refunded, cancelled] = collectedRuns(attemptOf({ name: 'A refund is paid', line: 9 }), attemptOf({ name: 'A customer cancels', line: 4 }));

    expect(refunded?.unobserved).toEqual([{ reason: 'channelRefused', system: 'ws:live', cause: 'refused (401)' }, { reason: 'busLate', system: 'default', waitedMs: 500 }]);
    expect(cancelled).not.toHaveProperty('unobserved');
  });

  it("keeps what another scenario observed when one starts an attempt", () => {
    executionLog.beginAttempt(refund, 'trace-1');
    executionLog.recordUncalled(refund, ['payments:refund']);
    executionLog.beginAttempt(cancel, 'trace-2');

    expect(collectedRuns(attemptOf({ name: 'A refund is paid', line: 9 }))[0]).toMatchObject({ uncalledStubs: ['payments:refund'] });
  });

  it('marks every run with the stack, the filter and the migration the process was started with, and the calls it could not tell', () => {
    writeRunVariables(process.env, { stack: 'postgres', filter: { tags: '@orders', declared: 3 }, migration: '@semantic' });
    executionLog.recordSutCallsUnrecorded(true);

    const [migrated, other] = collectedRuns(attemptOf({ name: 'A customer cancels', line: 4, tags: ['@semantic'] }), attemptOf({ name: 'A refund is paid', line: 9 }));

    expect([migrated, other]).toMatchObject([
      { stack: 'postgres', filter: { tags: '@orders', declared: 3 }, sutCallsUnrecorded: true, migration: { tags: '@semantic', marked: true } },
      { stack: 'postgres', filter: { tags: '@orders', declared: 3 }, sutCallsUnrecorded: true, migration: { tags: '@semantic', marked: false } },
    ]);
  });

  it('marks every run with what the run played of the suite', () => {
    const runs = collectedRunsOfARun('part', attemptOf({ name: 'A customer cancels', line: 4 }), attemptOf({ name: 'A refund is paid', line: 9 }));

    expect(runs.map((run) => run.suitePlayed)).toEqual(['part', 'part']);
  });

  it('marks every run of a process Cucumber played without strict mode, and no run of one played strictly', () => {
    writeRunVariables(process.env, { notStrict: true });
    expect(collectedRuns(attemptOf({ name: 'A customer cancels', line: 4 }))[0]).toMatchObject({ notStrict: true });

    writeRunVariables(process.env, { notStrict: undefined });
    expect(collectedRuns(attemptOf({ name: 'A customer cancels', line: 4 }))[0]).not.toHaveProperty('notStrict');
  });

  it('marks every run of a process run did not start as played outside it, its ways of doing left unplayed', () => {
    writeRunVariables(process.env, { waysPlayed: undefined });
    expect(collectedRuns(attemptOf({ name: 'A customer cancels', line: 4 }))[0]).toMatchObject({ playedOutsideRun: true });

    writeRunVariables(process.env, { waysPlayed: true });
    expect(collectedRuns(attemptOf({ name: 'A customer cancels', line: 4 }))[0]).not.toHaveProperty('playedOutsideRun');
  });

  it('marks a scenario Cucumber never started: every result skipped, none taking any time, its hooks never run', () => {
    const notStarted = { ...attemptOf({ name: 'A customer cancels', line: 4, status: 'SKIPPED' }), testCase: { testSteps: [{ id: 'h1' }, { id: 't1', pickleStepId: 'p1' }] }, stepResults: { h1: result('SKIPPED', 0), t1: result('SKIPPED', 0) } } as unknown as ReturnType<typeof attemptOf>;

    expect(collectedRuns(notStarted)).toEqual([expect.objectContaining({ ...cancel, status: 'skipped', notStarted: true })]);
  });

  it('marks no scenario a hook of the project skipped: the hooks before it ran, and took their time', () => {
    const skippedByAHook = { ...attemptOf({ name: 'A customer cancels', line: 4, status: 'SKIPPED' }), testCase: { testSteps: [{ id: 'h1' }, { id: 't1', pickleStepId: 'p1' }] }, stepResults: { h1: result('PASSED', 1), t1: result('SKIPPED', 0) } } as unknown as ReturnType<typeof attemptOf>;

    expect(collectedRuns(skippedByAHook)[0]).not.toHaveProperty('notStarted');
  });

  it('marks no stack for a process started with an empty one', () => {
    writeRunVariables(process.env, { stack: '' });

    expect(collectedRuns(attemptOf({ name: 'A customer cancels', line: 4 }))[0]).not.toHaveProperty('stack');
  });
});
