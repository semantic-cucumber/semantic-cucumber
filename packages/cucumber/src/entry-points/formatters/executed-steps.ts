import type * as messages from '@cucumber/messages';

const EXECUTED = new Set(['PASSED', 'FAILED', 'PENDING']);

/**
 * Whether the run executed any step or hook. Cucumber does not tell a formatter that it runs under `--dry-run`: it
 * reports every hook and step skipped, the steps without a definition undefined, having executed none. Read from
 * what happened, so that a dry run asked for in the configuration or by a profile is told as well.
 */
export class ExecutedSteps {
  private reported = 0;
  private executed = false;

  readonly listen = (envelope: messages.Envelope): void => {
    const result = envelope.testStepFinished?.testStepResult;
    if (result === undefined) return;
    this.reported += 1;
    if (EXECUTED.has(result.status)) this.executed = true;
  };

  /** True when steps were reported and none was executed; a run that played no scenario at all is another case. */
  get none(): boolean {
    return this.reported > 0 && !this.executed;
  }
}
