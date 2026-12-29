import { describe, expect, it } from 'vitest';
import { interruptedRunShownOf } from '../../../../../src/report/pages/run-report/frame/interrupted-run-banner';
import { partialRunShownOf } from '../../../../../src/report/pages/run-report/frame/partial-run-banner';

const ENDED_AT = Date.parse('2026-10-29T08:15:00Z');
const runOf = (notStarted: readonly string[], suitePlayed: 'whole' | 'part' = 'whole') => ({
  scenarios: [{ key: 'a' }, { key: 'b' }, { key: 'c' }],
  execution: { suitePlayed, summary: { endedAt: ENDED_AT }, byScenario: { a: { status: 'passed' }, b: { status: 'failed' }, c: notStarted.includes('c') ? { status: 'skipped', notStarted: true } : { status: 'passed' } } },
});
const found = { played: 3, total: 3, at: new Date(ENDED_AT), completeAddress: '/projects/shop/execution' };

describe('the banner of a run Cucumber stopped before some scenarios', () => {
  it('counts the scenarios it started, at the end of the run, and leads to the last complete run when there is one', () => {
    expect(interruptedRunShownOf(runOf(['c']), found)).toEqual({ started: 2, total: 3, at: new Date(ENDED_AT), completeAddress: '/projects/shop/execution' });
    expect(interruptedRunShownOf(runOf(['c']))).toEqual({ started: 2, total: 3, at: new Date(ENDED_AT) });
  });

  it('is dated by the last of its stacks, as the banner of a partial run is', () => {
    const lastStack = ENDED_AT + 60_000;
    const onEveryStack = (suitePlayed: 'whole' | 'part') => {
      const run = runOf(['c'], suitePlayed);
      return { ...run, execution: { ...run.execution, matrix: { verdict: { endedAt: lastStack } } } };
    };

    expect(interruptedRunShownOf(onEveryStack('whole'))?.at).toEqual(new Date(lastStack));
    expect(partialRunShownOf(undefined, onEveryStack('part'))?.at).toEqual(new Date(lastStack));
  });

  it('says on a front that the measures of the whole suite are left to a complete run', () => {
    const front = { pages: [{ kind: 'page', route: '/cart' }] };

    expect(interruptedRunShownOf({ ...runOf(['c']), ...front })?.frontMeasuresLeftOut).toBe(true);
    expect(interruptedRunShownOf({ ...runOf(['c'], 'part'), ...front })?.frontMeasuresLeftOut).toBeUndefined();
    expect(interruptedRunShownOf(runOf(['c']))?.frontMeasuresLeftOut).toBeUndefined();
  });

  it('is none for a run Cucumber did not stop', () => {
    expect(interruptedRunShownOf(runOf([]), found)).toBeUndefined();
  });

  it('takes the place of the banner of a partial run the server found for a run of the whole suite it stopped: that one would say every scenario played', () => {
    expect(partialRunShownOf(found, runOf(['c']))).toBeUndefined();
    expect(partialRunShownOf(found, runOf(['c'], 'part'))).toMatchObject({ played: 3, total: 3 });
  });
});
