import { describe, expect, it } from 'vitest';
import type * as messages from '@cucumber/messages';
import { ExecutedSteps } from '../../../src/entry-points/formatters/executed-steps';

const ZERO = { seconds: 0, nanos: 0 };
const stepFinished = (status: string): messages.Envelope =>
  ({ testStepFinished: { testCaseStartedId: 'case-1', testStepId: 'step-1', testStepResult: { status, duration: ZERO }, timestamp: ZERO } }) as messages.Envelope;

function after(...statuses: string[]): ExecutedSteps {
  const steps = new ExecutedSteps();
  for (const status of statuses) steps.listen(stepFinished(status));
  return steps;
}

describe('whether a run executed anything', () => {
  // What Cucumber reports under --dry-run: every hook and step skipped, the steps without a definition undefined.
  it('executed nothing when every step and hook is reported skipped, undefined or ambiguous', () => {
    expect(after('SKIPPED', 'SKIPPED', 'UNDEFINED', 'SKIPPED', 'AMBIGUOUS').none).toBe(true);
  });

  it('executed something as soon as one step or hook passed, failed or is pending', () => {
    expect(after('SKIPPED', 'PASSED', 'SKIPPED').none).toBe(false);
    expect(after('FAILED', 'SKIPPED').none).toBe(false);
    expect(after('PENDING', 'SKIPPED').none).toBe(false);
  });

  // A suite all of whose steps lack a definition still runs its hooks: a real run, to be reported.
  it('executed something when only a hook ran, before steps all undefined', () => {
    expect(after('PASSED', 'UNDEFINED', 'SKIPPED').none).toBe(false);
  });

  it('is not said to have executed nothing when it played no scenario at all', () => {
    expect(new ExecutedSteps().none).toBe(false);
  });
});
