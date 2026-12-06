import type * as messages from '@cucumber/messages';
import { describe, expect, it } from 'vitest';
import type { ScenarioStatus } from '../../../../src/model/facts/run/execution';
import { errorSummary, stepOutcomes } from '../../../../src/model/facts/run/step-outcomes';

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

describe('the part of an error a reader can act on', () => {
  it('keeps a multi-line message, a diff for instance, up to the first stack frame', () => {
    expect(errorSummary('expected 3\nreceived 5\n    at x (a.ts:1:1)\n    at y (b.ts:2:2)')).toBe('expected 3\nreceived 5');
  });

  it('drops the "Error:" the red line already says', () => {
    expect(errorSummary('Error: No observed element matches')).toBe('No observed element matches');
  });

  it('bounds a long message', () => {
    const summary = errorSummary('x'.repeat(2000));
    expect(summary.length).toBeLessThan(700);
    expect(summary.endsWith('…')).toBe(true);
  });
});
