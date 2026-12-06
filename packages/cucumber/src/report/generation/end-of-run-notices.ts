// On globalThis, not in a module variable: the formatter and the steps may load two bundles of the library.
const TAKEN_OVER = Symbol.for('semantic-cucumber.end-of-run-notices');
const ATTACHED = Symbol.for('semantic-cucumber.execution-report-attached');

type Holder = Record<symbol, boolean | undefined>;

/**
 * The execution report ends the run with a summary: the notices the test process printed before Cucumber's
 * failures go there instead, once, in a line each. Without it, the test process still prints them:
 * nobody else would.
 */
export function takeOverEndOfRunNotices(): void {
  (globalThis as unknown as Holder)[TAKEN_OVER] = true;
}

export function endOfRunNoticesTakenOver(): boolean {
  return (globalThis as unknown as Holder)[TAKEN_OVER] === true;
}

// Whatever its options: without the formatter, a run under the project's own command writes no report at all.
export function attachExecutionReport(): void {
  (globalThis as unknown as Holder)[ATTACHED] = true;
}

export function executionReportAttached(): boolean {
  return (globalThis as unknown as Holder)[ATTACHED] === true;
}

/** Between two runs of one process — the tests — the next one starts without a summary. */
export function releaseEndOfRunNotices(): void {
  delete (globalThis as unknown as Holder)[TAKEN_OVER];
  delete (globalThis as unknown as Holder)[ATTACHED];
}
