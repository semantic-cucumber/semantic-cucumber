import type { PickledScenario } from '../../vocabulary/scenario-identity';

export type StepOfScenario = PickledScenario & { readonly pickle?: { readonly id?: string }; readonly testCaseStartedId?: string };

type HookRegistrar = (options: { timeout: number }, handler: (parameter: StepOfScenario) => Promise<void>) => void;

/**
 * Runs a task before the first step of each scenario, after every `BeforeAll` and `Before` of the suite has run. A step
 * hook, not a `Before`: Cucumber counts a `Before` as a step of every scenario. Every step of a scenario awaits the same
 * promise: after a failure, no step runs without what the task set up, and the next attempt tries
 * again.
 */
export function beforeEachScenarioFirstStep(beforeStep: HookRegistrar, timeoutMs: number, task: (step: StepOfScenario) => Promise<void>): void {
  let attempt: string | undefined;
  let done: Promise<void> | undefined;
  beforeStep({ timeout: timeoutMs }, (parameter) => {
    // A retry keeps the pickle, and the attempt before it was ended by its After.
    const current = parameter.testCaseStartedId ?? parameter.pickle?.id;
    if (done === undefined || current !== attempt) {
      attempt = current;
      done = task(parameter);
    }
    return done;
  });
}
