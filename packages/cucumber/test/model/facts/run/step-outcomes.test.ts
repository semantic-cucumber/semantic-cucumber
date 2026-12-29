import type * as messages from '@cucumber/messages';
import { describe, expect, it } from 'vitest';
import type { ScenarioStatus } from '../../../../src/model/facts/run/execution';
import { errorSummary, failedHooksOf, stepOutcomes } from '../../../../src/model/facts/run/step-outcomes';

const statusOf = (status: messages.TestStepResultStatus): ScenarioStatus => status.toLowerCase() as ScenarioStatus;
const result = (status: string, message?: string) =>
  ({ status, duration: { seconds: 0, nanos: 0 }, ...(message !== undefined ? { message } : {}) }) as unknown as messages.TestStepResult;

describe('how each step of a scenario went', () => {
  const attempt = {
    pickle: { steps: [{ id: 'p1', text: 'the stock is untouched' }, { id: 'p2', text: 'inventory announces a shortage' }, { id: 'p3', text: 'nothing else' }] },
    testCase: { testSteps: [{ id: 'hook' }, { id: 't1', pickleStepId: 'p1' }, { id: 't2', pickleStepId: 'p2' }, { id: 't3', pickleStepId: 'p3' }] },
    stepResults: {
      hook: result('PASSED'),
      t1: result('PASSED'),
      t2: result('FAILED', 'No message on inventory within 5000 ms\n    at Object.<anonymous> (steps.ts:12:3)'),
      t3: result('SKIPPED'),
    },
  };

  it('gives each step its outcome, in order, hooks aside', () => {
    expect(stepOutcomes(attempt, statusOf).map((step) => step.status)).toEqual(['passed', 'failed', 'skipped']);
  });

  it('keeps the message of the failing step, without its stack', () => {
    expect(stepOutcomes(attempt, statusOf)[1]).toEqual({ text: 'inventory announces a shortage', status: 'failed', message: 'No message on inventory within 5000 ms' });
  });

  it('keeps no message for a step that did not fail', () => {
    expect(stepOutcomes(attempt, statusOf)[0]).not.toHaveProperty('message');
  });

  it('says unknown for a step that never got a result', () => {
    const unfinished = { ...attempt, stepResults: { t1: result('PASSED') } };
    expect(stepOutcomes(unfinished, statusOf)[1]?.status).toBe('unknown');
  });
});

describe('the hooks that failed in a scenario', () => {
  const played = (...results: [id: string, status: string, message?: string][]) => ({
    pickle: { steps: [{ id: 'p1', text: 'the stock is untouched' }] },
    testCase: { testSteps: [{ id: 'before' }, { id: 't1', pickleStepId: 'p1' }, { id: 'after' }] },
    stepResults: Object.fromEntries(results.map(([id, status, message]) => [id, result(status, message)])),
  });

  it('are told with when they ran and their message, which no step carries', () => {
    expect(failedHooksOf(played(['before', 'FAILED', 'Error: stopped on purpose\n    at hooks.ts:3:9'], ['t1', 'SKIPPED'], ['after', 'PASSED']), statusOf)).toEqual([{ kind: 'before', message: 'stopped on purpose' }]);
    expect(failedHooksOf(played(['before', 'PASSED'], ['t1', 'PASSED'], ['after', 'FAILED', 'the database is closed']), statusOf)).toEqual([{ kind: 'after', message: 'the database is closed' }]);
  });

  it('are none when a hook skips the scenario, or when a step alone failed', () => {
    expect(failedHooksOf(played(['before', 'SKIPPED'], ['t1', 'SKIPPED'], ['after', 'SKIPPED']), statusOf)).toEqual([]);
    expect(failedHooksOf(played(['before', 'PASSED'], ['t1', 'FAILED', 'no stock'], ['after', 'PASSED']), statusOf)).toEqual([]);
  });
});

describe('the part of an error a reader can act on', () => {
  it('keeps a multi-line message, a diff for instance, up to the first stack frame', () => {
    expect(errorSummary('expected 3\nreceived 5\n    at x (a.ts:1:1)\n    at y (b.ts:2:2)')).toBe('expected 3\nreceived 5');
  });

  it('drops the "Error:" the red line already says', () => {
    expect(errorSummary('Error: No observed element matches')).toBe('No observed element matches');
  });

  it.each([
    ['a quoted password', 'password: "correct horse battery staple"', 'correct'],
    ['the credentials of an address', 'ws://agent:hunter22hunter22@live.example/feed', 'hunter22'],
  ])('tells no secret its bound falls on, %s', (_what, written, secret) => {
    // The bound is of 600 characters: whatever it is, one of these messages has it fall inside the secret.
    for (let before = 540; before < 600; before += 1) expect(errorSummary(`${'x'.repeat(before)} ${written}`)).not.toContain(secret);
  });

  it('cuts between two words: a path cut in its middle would tell the start of a folder nobody knows any longer', () => {
    for (let before = 580; before < 600; before += 1) expect(errorSummary(`${'x '.repeat(before / 2)}/home/alice/shop/src/pay.ts and more`)).not.toMatch(/\/home\/[^/]*…$/);
  });

  it('bounds a long message', () => {
    const summary = errorSummary('x'.repeat(2000));
    expect(summary.length).toBeLessThan(700);
    expect(summary.endsWith('…')).toBe(true);
  });
});
