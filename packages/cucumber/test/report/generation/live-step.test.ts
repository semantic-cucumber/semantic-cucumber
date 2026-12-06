import type * as messages from '@cucumber/messages';
import { describe, expect, it } from 'vitest';
import type { ScenarioStatus } from '../../../src/model/facts/run/execution';
import { liveStepLine } from '../../../src/report/generation/live-step';
import { markedPayload } from '../../../src/support/run-stream';

const statusOf = (status: messages.TestStepResultStatus): ScenarioStatus => status.toLowerCase() as ScenarioStatus;
const result = (status: string, nanos: number, message?: string) =>
  ({ status, duration: { seconds: 1, nanos }, ...(message !== undefined ? { message } : {}) }) as unknown as messages.TestStepResult;

const attempt = {
  pickle: { name: 'Cancelling releases the reservation', steps: [{ id: 'p1', text: 'a reservation is held' }, { id: 'p2', text: 'the event is published' }] },
  testCase: { testSteps: [{ id: 'hook' }, { id: 't1', pickleStepId: 'p1' }, { id: 't2', pickleStepId: 'p2' }] },
  stepResults: { t1: result('PASSED', 250_000_000), t2: result('FAILED', 0, 'Kafka is unreachable on localhost:9094\n    at connect (bus.ts:3:1)') },
};
const read = (line: string | undefined) => (line === undefined ? undefined : markedPayload('step', line));

describe('the line a run writes for the IDE as each step of a scenario goes', () => {
  it('says which step began, its rank among the steps of its scenario', () => {
    expect(read(liveStepLine(attempt, 't2', undefined, statusOf))).toEqual({ scenario: 'Cancelling releases the reservation', index: 1, total: 2, text: 'the event is published', status: 'running' });
  });

  it('says how a finished step went and how long it took', () => {
    expect(read(liveStepLine(attempt, 't1', attempt.stepResults.t1, statusOf))).toEqual({ scenario: 'Cancelling releases the reservation', index: 0, total: 2, text: 'a reservation is held', status: 'passed', durationMs: 1250 });
  });

  it('carries why a step failed, without its stack', () => {
    expect(read(liveStepLine(attempt, 't2', attempt.stepResults.t2, statusOf))).toMatchObject({ status: 'failed', message: 'Kafka is unreachable on localhost:9094' });
  });

  it('writes nothing for a hook, which is no step of the scenario', () => {
    expect(liveStepLine(attempt, 'hook', result('PASSED', 0), statusOf)).toBeUndefined();
  });

  it('starts with its marker, so that the IDE tells it from the console', () => {
    expect(liveStepLine(attempt, 't1', undefined, statusOf)?.startsWith('@@STEP@@{')).toBe(true);
  });
});
