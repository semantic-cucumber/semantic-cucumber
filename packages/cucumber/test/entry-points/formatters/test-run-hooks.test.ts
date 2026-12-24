import { describe, expect, it } from 'vitest';
import type * as messages from '@cucumber/messages';
import { TestRunHooks } from '../../../src/entry-points/formatters/test-run-hooks';

const ZERO = { seconds: 0, nanos: 0 };
const hookFinished = (status: string): messages.Envelope =>
  ({ testRunHookFinished: { testRunHookStartedId: 'hook-1', result: { status, duration: ZERO }, timestamp: ZERO } }) as messages.Envelope;
const stepFinished = (status: string): messages.Envelope =>
  ({ testStepFinished: { testCaseStartedId: 'case-1', testStepId: 'step-1', testStepResult: { status, duration: ZERO }, timestamp: ZERO } }) as messages.Envelope;

describe('the hooks Cucumber runs outside every scenario', () => {
  it('know when one of them failed', () => {
    const hooks = new TestRunHooks();

    hooks.listen(hookFinished('PASSED'));
    hooks.listen(hookFinished('FAILED'));

    expect(hooks.failed).toBe(true);
  });

  it('have not failed when each of them passed', () => {
    const hooks = new TestRunHooks();

    hooks.listen(hookFinished('PASSED'));

    expect(hooks.failed).toBe(false);
  });

  it('stop the run when one fails and no scenario starts, and say why', () => {
    const hooks = new TestRunHooks();

    hooks.listen({ testRunHookFinished: { testRunHookStartedId: 'hook-1', result: { status: 'FAILED', message: 'Error: no broker', duration: ZERO }, timestamp: ZERO } } as messages.Envelope);

    expect(hooks.stoppedTheRun).toBe(true);
    expect(hooks.failures).toEqual(['Error: no broker']);
  });

  it('do not stop the run when an AfterAll fails once scenarios were played', () => {
    const hooks = new TestRunHooks();

    hooks.listen({ testCaseStarted: { id: 'started-1', testCaseId: 'case-1', attempt: 0, timestamp: ZERO } } as messages.Envelope);
    hooks.listen(hookFinished('FAILED'));

    expect(hooks.failed).toBe(true);
    expect(hooks.stoppedTheRun).toBe(false);
  });

  it('are not said to have failed by a failed step of a scenario', () => {
    const hooks = new TestRunHooks();

    hooks.listen(stepFinished('FAILED'));

    expect(hooks.failed).toBe(false);
  });
});
