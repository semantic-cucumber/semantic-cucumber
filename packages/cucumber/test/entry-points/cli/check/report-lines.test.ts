import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { reportScopeLine } from '../../../../src/entry-points/cli/check/report-lines';

const en = createTranslator(CATALOGS.en, 'en');
const scope = { featureFiles: 3, scenarios: 13, steps: 80, actions: 3 };

describe('what a report holds, in one line', () => {
  it('counts as run does, and says when the page holds no run', () => {
    expect(reportScopeLine(scope, undefined, en)).toBe('3 .feature files · 13 scenarios · 80 steps · 3 use cases · analysis only, no run');
  });

  it('says which run the page holds, from when, and how it went', () => {
    const run = {
      playedAt: '04/10/2026, 19:10',
      runs: [
        { feature: 'features/orders.feature', line: 3, scenario: 'an order', status: 'passed' as const },
        { feature: 'features/orders.feature', line: 9, scenario: 'another order', status: 'failed' as const },
      ],
    };

    expect(reportScopeLine(scope, run, en)).toBe('3 .feature files · 13 scenarios · 80 steps · 3 use cases · with the run of 04/10/2026, 19:10 (1 failed, 1 passed)');
  });

  it('names the last complete run a served page shows, read from its model, where the clone holds another', () => {
    const run = { playedAt: '04/10/2026, 19:10', passed: 1, total: 2 };

    expect(reportScopeLine(scope, run, en)).toBe('3 .feature files · 13 scenarios · 80 steps · 3 use cases · with the last complete run, of 04/10/2026, 19:10 (1 of 2 scenarios green)');
  });

  it('tells after the last complete run the partial one played since, as the home of the page does', () => {
    const run = { playedAt: '04/10/2026, 19:10', passed: 2, total: 2, partialSince: { played: 1, total: 2, playedAt: '04/10/2026, 19:12' } };

    expect(reportScopeLine(scope, run, en)).toBe(
      '3 .feature files · 13 scenarios · 80 steps · 3 use cases · with the last complete run, of 04/10/2026, 19:10 (2 of 2 scenarios green) · a more recent partial run, 1 scenario of 2, of 04/10/2026, 19:12',
    );
  });

  it('counts the scenarios of the run as the report does, not their executions', () => {
    const order = { feature: 'features/orders.feature', line: 3, scenario: 'an order', status: 'passed' as const };
    const run = { playedAt: '04/10/2026, 19:10', runs: [order, { ...order, scenario: 'an order · via the legacy route' }] };

    expect(reportScopeLine(scope, run, en)).toBe('3 .feature files · 13 scenarios · 80 steps · 3 use cases · with the run of 04/10/2026, 19:10 (1 passed)');
  });
});
