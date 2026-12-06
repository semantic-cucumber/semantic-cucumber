import { describe, expect, it } from 'vitest';
import { elementRunOf } from '../../../../../src/report/pages/run-report/front/element-run';

const modelWith = (execution: object | null, coverage?: object) =>
  ({ scenarios: [{ feature: 'f', scenario: 's', label: 'S' }], execution, ...(coverage === undefined ? {} : { actionCoverage: coverage }) }) as never;

describe('what the run says of the declared elements', () => {
  const run = elementRunOf(
    modelWith({
      byScenario: {
        passed: {
          status: 'passed',
          screenReads: [
            { system: 'dom:/cart::sites', change: { kind: 'entries', count: 2 } },
            { system: 'x', systemKey: 'dom:/cart::lineActions', change: { kind: 'entries', count: 0 } },
            { system: 'dom:/cart::title', change: { kind: 'keptNow' } },
          ],
          observedEffects: [
            { system: 'dom:layout::toasts', change: { kind: 'entries', count: 1 } },
            { system: 'dom:/orders::orders', change: { kind: 'state', created: 0, updated: 0, removed: 1 } },
          ],
        },
        failed: { status: 'failed' },
      },
    }),
  );

  it('holds a region seen present when a read of the screen counted something in it, or read a value', () => {
    expect([run.seenPresent!('dom:/cart::sites'), run.seenPresent!('dom:/cart::title'), run.seenPresent!('dom:/cart::lineActions')]).toEqual([true, true, false]);
  });

  it('holds a region seen present when a Then saw it appear', () => {
    expect(run.seenPresent!('dom:layout::toasts')).toBe(true);
  });

  // A disappearance proves the occurrence was shown when the act began.
  it('holds a region seen present when a Then saw an occurrence of it go', () => {
    expect(run.seenPresent!('dom:/orders::orders')).toBe(true);
  });

  it('holds a region seen missing when a read of the screen counted nothing, named by its system key', () => {
    expect([run.seenAbsent!('dom:/cart::lineActions'), run.seenAbsent!('x'), run.seenAbsent!('dom:/cart::sites')]).toEqual([true, false, false]);
  });

  it('counts as played only the scenarios that passed', () => {
    expect([run.played!('passed'), run.played!('failed')]).toEqual([true, false]);
  });

  it('plays every scenario of a model without a run', () => {
    expect(elementRunOf(modelWith(null)).played!('any')).toBe(true);
  });

  it('keeps for each action the page the coverage saw it on', () => {
    const coverage = { pages: [{ route: '/login', actions: [{ scenarios: ['a'] }] }, { actions: [{ scenarios: ['b'] }] }] };
    expect(elementRunOf(modelWith(null, coverage)).actions).toEqual([
      { scenarios: ['a'], seenOn: '/login' },
      { scenarios: ['b'], seenOn: '*' },
    ]);
  });

  it('keeps the declared actions the coverage saw on no screen', () => {
    const coverage = { pages: [], neverShown: [{ route: '/login', key: 'forgotPassword' }] };
    expect(elementRunOf(modelWith(null, coverage)).neverShown).toEqual([{ route: '/login', key: 'forgotPassword' }]);
  });
});
