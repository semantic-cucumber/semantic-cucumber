import type * as messages from '@cucumber/messages';

/**
 * Whether a BeforeAll or an AfterAll failed. From Cucumber 12 on, such a hook no longer throws: it is reported by a
 * message, and its failure hides in `success` behind any failed scenario.
 */
export class TestRunHooks {
  private failedOnce = false;

  readonly listen = (envelope: messages.Envelope): void => {
    if (envelope.testRunHookFinished?.result.status === 'FAILED') this.failedOnce = true;
  };

  get failed(): boolean {
    return this.failedOnce;
  }
}
