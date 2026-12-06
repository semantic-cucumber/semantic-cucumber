import { describe, expect, it } from 'vitest';
import { measuresOfTheSuiteLeftOut } from '../../../../../src/model/judgements/project/run/coverage-shown';

const runOf = (suitePlayed: 'whole' | 'part' | 'narrowerStack', notStarted: boolean) => ({
  scenarios: [{ key: 'a' }, { key: 'b' }],
  execution: { suitePlayed, byScenario: { a: { status: 'failed' }, b: notStarted ? { status: 'skipped', notStarted: true } : { status: 'passed' } } },
  ...(suitePlayed === 'part' ? { playedPart: {} } : {}),
});

describe('what a front leaves to a complete run, the measures taken across its whole suite', () => {
  it('is left after a run of a part chosen by hand, or a run Cucumber stopped before some scenarios', () => {
    expect(measuresOfTheSuiteLeftOut(runOf('part', false))).toBe(true);
    expect(measuresOfTheSuiteLeftOut(runOf('whole', true))).toBe(true);
    expect(measuresOfTheSuiteLeftOut(runOf('narrowerStack', true))).toBe(true);
  });

  // A narrower stack keeps the totals of the whole suite: its scenarios all played.
  it('is shown after a run of the whole suite, on its stack or a narrower one, and without a run', () => {
    expect(measuresOfTheSuiteLeftOut(runOf('whole', false))).toBe(false);
    expect(measuresOfTheSuiteLeftOut(runOf('narrowerStack', false))).toBe(false);
    expect(measuresOfTheSuiteLeftOut({ scenarios: [{ key: 'a' }], execution: null })).toBe(false);
  });
});
