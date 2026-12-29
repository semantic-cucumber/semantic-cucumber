import { describe, expect, it } from 'vitest';
import { analysedOnce, finalAttempts, persistsTraceOnly, reportDelivery } from '../../../src/entry-points/formatters/execution-report-rules';

describe('reportDelivery', () => {
  it('writes the page when given a file', () => {
    expect(reportDelivery({ out: 'report.html' })).toEqual({ write: true, serve: false });
  });

  it('serves the page without a file', () => {
    expect(reportDelivery({})).toEqual({ write: false, serve: true });
  });

  it('writes and serves when both are asked, as semantic-cucumber run does', () => {
    expect(reportDelivery({ out: 'reports/report.html', serve: true })).toEqual({ write: true, serve: true });
  });
});

describe('persistsTraceOnly', () => {
  it('writes only the trace for a run started from a report already open', () => {
    expect(persistsTraceOnly({ serve: false })).toBe(true);
  });

  it('writes the page too with --no-serve, which gives it a file', () => {
    expect(persistsTraceOnly({ out: 'reports/report.html', serve: false })).toBe(false);
    expect(reportDelivery({ out: 'reports/report.html', serve: false })).toEqual({ write: true, serve: false });
  });
});

describe('finalAttempts', () => {
  it('keeps only the last attempt of a scenario that --retry played again', () => {
    const failedThenRetried = { id: 'first', willBeRetried: true };
    const passedOnRetry = { id: 'second', willBeRetried: false };
    const playedOnce = { id: 'other', willBeRetried: false };

    expect(finalAttempts([failedThenRetried, passedOnRetry, playedOnce])).toEqual([passedOnRetry, playedOnce]);
  });
});

describe('analysedOnce', () => {
  it('analyses the project once, however many times the model and the page ask for it', () => {
    let analyses = 0;
    const analysis = analysedOnce(() => ({ analysis: ++analyses }));

    analysis();
    analysis();

    expect(analyses).toBe(1);
    expect(analysis()).toEqual({ analysis: 1 });
  });
});
