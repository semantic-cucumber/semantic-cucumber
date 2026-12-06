import { describe, expect, it } from 'vitest';
import type { Incompleteness, IncompletenessKind, ScenarioProblem } from '../../../../../src/model/judgements/project/migration/incomplete-scenarios';
import { scenariosToMigrate } from '../../../../../src/model/judgements/project/migration/scenarios-to-migrate';

function problem(kind: IncompletenessKind): ScenarioProblem {
  return { kind, line: 4 };
}

function incompletenessOf(total: number, scenarios: readonly (readonly IncompletenessKind[])[]): Incompleteness {
  return {
    measuredWithRun: true,
    total,
    complete: total - scenarios.length,
    semantic: total - scenarios.filter((kinds) => kinds.some((kind) => !['unassertedEffect', 'uncalledMock', 'missedOutage'].includes(kind))).length,
    counts: {} as Incompleteness['counts'],
    scenarios: scenarios.map((kinds, index) => ({ key: `features/order.feature:${index}`, problems: kinds.map(problem) })),
  };
}

describe('the scenarios to migrate', () => {
  it('counts every scenario the semantic gauge leaves out, of all the scenarios', () => {
    const incompleteness = incompletenessOf(10, [['classicGiven'], ['undefinedStep'], ['severalActs']]);

    expect(scenariosToMigrate(incompleteness)).toMatchObject({ count: 3, total: 10 });
  });

  it('leaves out a migrated scenario whose run only found a gap in its test', () => {
    const incompleteness = incompletenessOf(4, [['uncalledMock'], ['unassertedEffect', 'missedOutage'], ['classicThen', 'uncalledMock']]);

    expect(scenariosToMigrate(incompleteness)).toMatchObject({ count: 1, byReason: [{ reason: 'classicStep', count: 1 }] });
  });

  it('files each scenario under its first reason, an unrecognized step before a classic step, a When without use case, several Whens', () => {
    const incompleteness = incompletenessOf(9, [
      ['undefinedStep', 'classicGiven'],
      ['classicThen', 'noUseCase'],
      ['classicGiven'],
      ['noUseCase', 'severalActs'],
      ['severalActs'],
      ['severalActs'],
    ]);

    expect(scenariosToMigrate(incompleteness).byReason).toEqual([
      { reason: 'undefinedStep', count: 1 },
      { reason: 'classicStep', count: 2 },
      { reason: 'noUseCase', count: 1 },
      { reason: 'severalActs', count: 2 },
    ]);
  });

  it('names no reason no scenario has', () => {
    const incompleteness = incompletenessOf(5, [['noUseCase']]);

    expect(scenariosToMigrate(incompleteness).byReason).toEqual([{ reason: 'noUseCase', count: 1 }]);
  });

  it('adds up its reasons to its count', () => {
    const incompleteness = incompletenessOf(20, [['undefinedStep'], ['classicGiven', 'classicThen'], ['noUseCase'], ['severalActs', 'uncalledMock'], ['missedOutage']]);
    const toMigrate = scenariosToMigrate(incompleteness);

    expect(toMigrate.byReason.reduce((sum, { count }) => sum + count, 0)).toBe(toMigrate.count);
    expect(toMigrate.count).toBe(incompleteness.total - incompleteness.semantic);
  });
});
