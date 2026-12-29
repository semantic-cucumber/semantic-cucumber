import { describe, expect, it } from 'vitest';
import type { ScenarioRun, ScenarioStatus } from '../../../../../src/model/facts/run/execution';
import { onStack, otherStackRuns, referenceRuns, stackMatrix } from '../../../../../src/model/judgements/project/run/stack-matrix';

const run = (scenario: string, stack: string, status: ScenarioStatus): ScenarioRun => ({
  feature: 'features/stock.feature',
  scenario,
  line: 3,
  status,
  durationMs: 1,
  stack,
});

describe('the suite played on several stacks, side by side', () => {
  const runs = [
    run('reserve', 'mysql + kafka', 'passed'),
    run('release', 'mysql + kafka', 'passed'),
    run('restock', 'mysql + kafka', 'failed'),
    run('reserve', 'postgres + rabbit', 'passed'),
    run('release', 'postgres + rabbit', 'failed'),
  ];
  const matrix = stackMatrix(runs);

  it('names the stacks in the order they played', () => {
    expect(matrix?.stacks).toEqual(['mysql + kafka', 'postgres + rabbit']);
  });

  it('gives each scenario its status on each stack', () => {
    expect(matrix?.scenarios['features/stock.feature:3|release']).toEqual({ 'mysql + kafka': 'passed', 'postgres + rabbit': 'failed' });
  });

  it('leaves out of a row the stack whose filter did not play the scenario', () => {
    expect(matrix?.scenarios['features/stock.feature:3|restock']).toEqual({ 'mysql + kafka': 'failed' });
  });

  it('designates a scenario green on one stack and red on another as divergent', () => {
    expect(matrix?.divergent).toEqual(['features/stock.feature:3|release']);
  });

  it('does not call divergent a scenario red on the only stack that played it', () => {
    expect(matrix?.divergent).not.toContain('features/stock.feature:3|restock');
  });

  it('holds a scenario green on a stack only if each of its ways is', () => {
    const ways = stackMatrix([
      run('reserve', 'a', 'passed'),
      run('reserve · via ui', 'a', 'failed'),
      run('reserve', 'b', 'passed'),
    ]);
    expect(ways?.scenarios['features/stock.feature:3|reserve']).toEqual({ a: 'failed', b: 'passed' });
    expect(ways?.divergent).toEqual(['features/stock.feature:3|reserve']);
  });

  // The matrix and the last run tell a scenario by the same status, whatever the order its ways ended in.
  it('tells a scenario on a stack by the gravest status of its ways, not by the first one that did not pass', () => {
    const ways = stackMatrix([run('reserve', 'a', 'undefined'), run('reserve · via ui', 'a', 'failed'), run('reserve', 'b', 'passed')]);

    expect(ways?.scenarios['features/stock.feature:3|reserve']).toEqual({ a: 'failed', b: 'passed' });
  });

  it('gives the verdict of every stack: a scenario passes only if it passes on each, and the run ends with the last stack', () => {
    const timed = [
      { ...run('reserve', 'mysql + kafka', 'passed'), endedAt: 1000 },
      { ...run('release', 'mysql + kafka', 'passed'), endedAt: 2000 },
      { ...run('reserve', 'postgres + rabbit', 'passed'), endedAt: 3000 },
      { ...run('release', 'postgres + rabbit', 'failed'), endedAt: 4000 },
    ];

    expect(stackMatrix(timed)?.verdict).toEqual({ scenarios: { passed: 1, failed: 1, other: 0, total: 2 }, endedAt: 4000, failedOn: [{ stack: 'postgres + rabbit', count: 1 }] });
  });

  it('names a stack among the failing only for the scenarios that failed there, not for those skipped', () => {
    const verdict = stackMatrix([
      run('reserve', 'mysql + kafka', 'passed'),
      run('release', 'mysql + kafka', 'passed'),
      run('reserve', 'postgres + rabbit', 'failed'),
      run('release', 'postgres + rabbit', 'skipped'),
    ])?.verdict;

    expect(verdict?.failedOn).toEqual([{ stack: 'postgres + rabbit', count: 1 }]);
  });

  it('counts what each stack played: a filtered stack plays only part of the suite', () => {
    expect(matrix?.played).toEqual({ 'mysql + kafka': 3, 'postgres + rabbit': 2 });
  });

  it('keeps the filter of each filtered stack, which makes the run a migration', () => {
    const filter = { tags: '@migrated', declared: 5 };
    const migrating = stackMatrix([run('reserve', 'kafka', 'passed'), { ...run('reserve', 'rabbit', 'passed'), filter }]);
    expect(migrating?.filters).toEqual({ rabbit: filter });
    expect(matrix?.filters).toEqual({});
  });

  it('makes no matrix of a run on one stack', () => {
    expect(stackMatrix([run('reserve', 'mysql', 'passed')])).toBeUndefined();
    expect(stackMatrix([{ feature: 'a.feature', scenario: 'one', line: 3, status: 'passed', durationMs: 1 }])).toBeUndefined();
  });
});

describe('the runs the report details', () => {
  it('are those of the first stack: a scenario on two stacks is one scenario, with two outcomes', () => {
    const runs = [run('reserve', 'a', 'passed'), run('reserve', 'b', 'failed')];
    expect(referenceRuns(runs)).toEqual([runs[0]]);
  });

  it('are all of them on a single stack', () => {
    const runs = [run('reserve', 'a', 'passed'), run('release', 'a', 'failed')];
    expect(referenceRuns(runs)).toEqual(runs);
  });
});

describe('the runs of the other stacks', () => {
  it('are kept under their own name, so that the scenario view can show each stack', () => {
    const runs = [run('reserve', 'kafka', 'passed'), run('reserve', 'rabbit', 'failed')];
    expect(otherStackRuns(runs)).toEqual([{ ...runs[1], scenario: onStack('reserve', 'rabbit') }]);
    expect(onStack('reserve', 'rabbit')).toBe('reserve · on rabbit');
  });

  it('are none on a single stack', () => {
    expect(otherStackRuns([run('reserve', 'kafka', 'passed')])).toEqual([]);
  });
});
