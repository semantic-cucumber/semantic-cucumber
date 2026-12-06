import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../../../src/i18n';
import { runVerdict } from '../../../../../src/entry-points/cli/run/run-verdict';
import { stackMoveSection, stackMoveVerdict } from '../../../../../src/entry-points/cli/run/stacks/stack-move';
import type { MigrationProgress } from '../../../../../src/model/judgements/project/migration/migration';

const en = createTranslator(CATALOGS.en, 'en');

const progress = (overrides: Partial<MigrationProgress> = {}): MigrationProgress => ({
  tags: '@migrated',
  stack: 'postgres + rabbit',
  marked: 3,
  total: 5,
  regressions: [],
  ready: [],
  pending: [],
  ...overrides,
});

describe('where the move to a stack stands, after --all-scenarios', () => {
  it('is named after the stack, and tells the scenarios already passing as the tag to add', () => {
    const lines = stackMoveSection(progress({ ready: ['features/access.feature:4|A clerk reads the stock', 'features/access.feature:9|A guest is refused'] }), en);

    expect(lines).toEqual([
      'Moving to postgres + rabbit',
      '  3 of 5 scenarios tagged @migrated.',
      '  2 more already pass here: tag them @migrated.',
      '    features/access.feature:4   A clerk reads the stock',
      '    features/access.feature:9   A guest is refused',
    ]);
  });

  it('names a tagged scenario that fails on the stack as a regression, before the ones ready', () => {
    const lines = stackMoveSection(progress({ regressions: ['features/stock.feature:3|Reserve'], ready: ['features/stock.feature:9|Restock'] }), en);

    expect(lines.slice(2)).toEqual([
      '  1 tagged @migrated fails here: a regression.',
      '    features/stock.feature:3   Reserve',
      '  1 more already passes here: tag it @migrated.',
      '    features/stock.feature:9   Restock',
    ]);
  });

  it('counts the untagged scenarios still failing, without listing them: the move goes on', () => {
    expect(stackMoveSection(progress({ marked: 0, pending: ['a|A', 'b|B'] }), en)).toEqual([
      'Moving to postgres + rabbit',
      '  None of the 5 scenarios is tagged @migrated yet.',
      '  2 not tagged yet still fail here.',
    ]);
  });

  it('adds to the verdict how many more are ready for the stack', () => {
    const verdict = runVerdict([{ feature: 'a.feature', line: 3, scenario: 'A', status: 'passed' }], 'file:///r.html', en, { readyFor: stackMoveVerdict(progress({ ready: ['a|A', 'b|B'] }), en) });

    expect(verdict.split('\n')[0]).toBe('✔ 1 scenario passed · 2 more ready for postgres + rabbit');
  });

  it('adds nothing to the verdict when no untagged scenario passes, or without --all-scenarios', () => {
    expect(stackMoveVerdict(progress(), en)).toBe('');
    expect(stackMoveVerdict(undefined, en)).toBe('');
  });
});
