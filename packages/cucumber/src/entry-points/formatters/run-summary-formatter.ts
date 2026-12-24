import { SummaryFormatter } from '@cucumber/cucumber';
import { libraryPackageRoot } from '../../support/library-root';
import { isHookShownInFailure, trimFailureMessage } from './failure-trim';
import { TestRunHooks } from './test-run-hooks';

type LogIssuesRequest = Parameters<SummaryFormatter['logIssues']>[0];
type TestCaseAttempt = LogIssuesRequest['issues'][number];

/**
 * Cucumber's summary, as `run` prints it: each failure without the hooks that passed, and its error
 * without the library's frames. A project's own `cucumber-js` keeps Cucumber's formatter as is.
 */
export default class RunSummaryFormatter extends SummaryFormatter {
  private readonly testRunHooks = new TestRunHooks();

  constructor(options: ConstructorParameters<typeof SummaryFormatter>[0]) {
    super(options);
    options.eventBroadcaster.on('envelope', this.testRunHooks.listen);
  }

  /** The hooks that failed outside every scenario first: Cucumber's summary leaves them out. */
  override logSummary(testRunDuration: Parameters<SummaryFormatter['logSummary']>[0]): void {
    // A run they stopped ends with their reason, said after the teardown.
    if (this.testRunHooks.failed && !this.testRunHooks.stoppedTheRun) this.logFailedHooks();
    super.logSummary(testRunDuration);
  }

  private logFailedHooks(): void {
    const libraryRoot = libraryPackageRoot();
    const failures = this.testRunHooks.failures.map((message) => (libraryRoot === undefined ? message : trimFailureMessage(message, libraryRoot, this.cwd)));
    this.log(`Failed hooks, outside the scenarios:\n\n${failures.map((failure) => `${failure.replace(/^(?=.)/gm, '  ')}\n\n`).join('')}`);
  }

  override logIssues({ issues, title }: LogIssuesRequest): void {
    const libraryRoot = libraryPackageRoot();
    super.logIssues({ issues: issues.map((issue) => this.trimmed(issue, libraryRoot)), title });
  }

  private trimmed(attempt: TestCaseAttempt, libraryRoot: string | undefined): TestCaseAttempt {
    const cwd = this.cwd;
    const stepResults =
      libraryRoot === undefined
        ? attempt.stepResults
        : Object.fromEntries(
            Object.entries(attempt.stepResults).map(([id, result]) => [
              id,
              result.message === undefined ? result : { ...result, message: trimFailureMessage(result.message, libraryRoot, cwd) },
            ]),
          );
    const testSteps = attempt.testCase.testSteps.filter(
      (step) => step.hookId === undefined || isHookShownInFailure(attempt.stepResults[step.id]?.status ?? 'UNKNOWN'),
    );
    return { ...attempt, stepResults, testCase: { ...attempt.testCase, testSteps } };
  }
}
