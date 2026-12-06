import { afterEach, describe, expect, it } from 'vitest';
import { attachExecutionReport, endOfRunNoticesTakenOver, executionReportAttached, releaseEndOfRunNotices, takeOverEndOfRunNotices } from '../../../src/report/generation/end-of-run-notices';

describe('the notices of the end of a run', () => {
  afterEach(() => releaseEndOfRunNotices());

  it('are printed by the test process while no summary takes them over', () => {
    expect(endOfRunNoticesTakenOver()).toBe(false);
  });

  it('are left to the summary once the execution report takes them over, whichever bundle asks', () => {
    takeOverEndOfRunNotices();

    expect(endOfRunNoticesTakenOver()).toBe(true);
    expect((globalThis as unknown as Record<symbol, unknown>)[Symbol.for('semantic-cucumber.end-of-run-notices')]).toBe(true);
  });

  it('know the execution report attached to the run, whatever its options, until the next run', () => {
    expect(executionReportAttached()).toBe(false);

    attachExecutionReport();
    expect(executionReportAttached()).toBe(true);

    releaseEndOfRunNotices();
    expect(executionReportAttached()).toBe(false);
  });
});
