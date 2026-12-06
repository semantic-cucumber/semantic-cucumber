import { describe, expect, it } from 'vitest';
import type { ScenarioRun, ScenarioStatus } from '../../../../../src/model/facts/run/execution';
import { migrationProgress, stackMoveFails, type MigrationProgress } from '../../../../../src/model/judgements/project/migration/migration';

const run = (scenario: string, status: ScenarioStatus, marked: boolean): ScenarioRun => ({
  feature: 'features/stock.feature',
  scenario,
  line: 3,
  status,
  durationMs: 1,
  migration: { tags: '@migrated', marked },
});

describe('where a migration stands, told by a stack played without its filter', () => {
  const progress = migrationProgress([
    run('reserve', 'passed', true),
    run('release', 'failed', true),
    run('restock', 'passed', false),
    run('forecast', 'failed', false),
  ]);

  it('counts the marked scenarios of all those played', () => {
    expect(progress).toMatchObject({ tags: '@migrated', marked: 2, total: 4 });
  });

  it('calls a marked scenario that fails a regression', () => {
    expect(progress?.regressions).toEqual(['features/stock.feature:3|release']);
  });

  it('calls an unmarked scenario that passes ready to mark', () => {
    expect(progress?.ready).toEqual(['features/stock.feature:3|restock']);
  });

  it('expects an unmarked scenario that fails: not migrated yet', () => {
    expect(progress?.pending).toEqual(['features/stock.feature:3|forecast']);
  });

  it('counts a marked scenario that passes in none of the three lists', () => {
    expect([...(progress?.regressions ?? []), ...(progress?.ready ?? []), ...(progress?.pending ?? [])]).not.toContain('features/stock.feature:3|reserve');
  });

  it('holds a scenario ready only if each of its ways passes', () => {
    const ways = migrationProgress([run('restock', 'passed', false), run('restock · via ui', 'failed', false)]);
    expect(ways).toMatchObject({ total: 1, ready: [], pending: ['features/stock.feature:3|restock'] });
  });

  it('counts an undefined or skipped scenario as not passing', () => {
    expect(migrationProgress([run('reserve', 'undefined', true)])?.regressions).toEqual(['features/stock.feature:3|reserve']);
  });

  it('says nothing for a run played with its filter', () => {
    expect(migrationProgress([{ feature: 'a.feature', scenario: 'one', line: 3, status: 'passed', durationMs: 1 }])).toBeUndefined();
  });
});

describe('whether a run with --all-scenarios fails', () => {
  const progress = (sorted: Partial<Pick<MigrationProgress, 'regressions' | 'pending'>>): MigrationProgress => ({
    tags: '@migrated',
    marked: 2,
    total: 4,
    regressions: [],
    ready: [],
    pending: [],
    ...sorted,
  });

  it('does not fail while scenarios not tagged yet fail: the move is still going on', () => {
    expect(stackMoveFails(progress({ pending: ['stock.feature:7|forecast'] }), false)).toBe(false);
  });

  it('fails when a tagged scenario fails: a regression', () => {
    expect(stackMoveFails(progress({ regressions: ['stock.feature:3|release'] }), false)).toBe(true);
  });

  it('fails when a hook failed outside every scenario, though no tagged scenario failed', () => {
    expect(stackMoveFails(progress({}), true)).toBe(true);
  });

  it('fails when a hook failed outside every scenario while scenarios not tagged yet fail', () => {
    expect(stackMoveFails(progress({ pending: ['stock.feature:7|forecast'] }), true)).toBe(true);
  });

  it('fails when the run played nothing it could sort', () => {
    expect(stackMoveFails(undefined, false)).toBe(true);
  });
});
