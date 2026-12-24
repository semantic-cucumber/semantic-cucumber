import type * as messages from '@cucumber/messages';

/**
 * Whether a BeforeAll or an AfterAll failed, and why. From Cucumber 12 on, such a hook no longer throws: it is
 * reported by a message, its failure hides in `success` behind any failed scenario, and the summary does not say it.
 */
export class TestRunHooks {
  private readonly reasons: string[] = [];
  private scenarioStarted = false;

  readonly listen = (envelope: messages.Envelope): void => {
    if (envelope.testCaseStarted !== undefined) this.scenarioStarted = true;
    const result = envelope.testRunHookFinished?.result;
    if (result?.status === 'FAILED') this.reasons.push(result.message ?? '');
  };

  get failed(): boolean {
    return this.reasons.length > 0;
  }

  /** The error of each hook that failed, its stack included, as Cucumber words it. */
  get failures(): readonly string[] {
    return this.reasons;
  }

  /** A BeforeAll failed and Cucumber played no scenario: such a run proved nothing, and has nothing to report. */
  get stoppedTheRun(): boolean {
    return this.failed && !this.scenarioStarted;
  }
}
