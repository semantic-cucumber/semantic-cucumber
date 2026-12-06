import { SummaryFormatter } from '@cucumber/cucumber';
import { libraryPackageRoot } from '../../support/library-root';
import { isHookShownInFailure, trimFailureMessage } from './failure-trim';

type LogIssuesRequest = Parameters<SummaryFormatter['logIssues']>[0];
type TestCaseAttempt = LogIssuesRequest['issues'][number];

/**
 * Cucumber's summary, as `run` prints it: each failure without the hooks that passed, and its error
 * without the library's frames. A project's own `cucumber-js` keeps Cucumber's formatter as is.
 */
export default class RunSummaryFormatter extends SummaryFormatter {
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
