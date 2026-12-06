import { describe, expect, it } from 'vitest';
import { expandedMoves, movesInto, type MovePlan } from './move-map';

const emptyPlan: MovePlan = { folders: {}, files: {}, tests: {} };

describe('the moves a plan expands to', () => {
  it('moves a whole folder, its sources and its tests', () => {
    const plan = { ...emptyPlan, folders: { effects: 'runtime/observation' } };
    const { moves, problems } = expandedMoves(plan, ['src/effects/log.ts', 'src/effects/deep/journal.ts', 'test/effects/log.test.ts', 'src/other.ts']);
    expect(problems).toEqual([]);
    expect(Object.fromEntries(moves)).toEqual({
      'src/effects/log.ts': 'src/runtime/observation/log.ts',
      'src/effects/deep/journal.ts': 'src/runtime/observation/deep/journal.ts',
      'test/effects/log.test.ts': 'test/runtime/observation/log.test.ts',
    });
  });

  it('moves a file into a folder, and the tests named after it with it', () => {
    const plan = { ...emptyPlan, files: { 'lsp/language-features': ['lsp/hover'] } };
    const files = ['src/lsp/hover.ts', 'test/lsp/hover.test.ts', 'test/lsp/hover.integration.test.ts', 'test/lsp/hovered.test.ts'];
    expect(Object.fromEntries(expandedMoves(plan, files).moves)).toEqual({
      'src/lsp/hover.ts': 'src/lsp/language-features/hover.ts',
      'test/lsp/hover.test.ts': 'test/lsp/language-features/hover.test.ts',
      'test/lsp/hover.integration.test.ts': 'test/lsp/language-features/hover.integration.test.ts',
    });
  });

  it('moves the tests of a file that sat at the root of the sources with it', () => {
    const plan = { ...emptyPlan, files: { support: ['posix-path'] } };
    expect(Object.fromEntries(expandedMoves(plan, ['src/posix-path.ts', 'test/posix-path.test.ts']).moves)).toEqual({
      'src/posix-path.ts': 'src/support/posix-path.ts',
      'test/posix-path.test.ts': 'test/support/posix-path.test.ts',
    });
  });

  it('moves a test named after no source where the plan says', () => {
    const plan = { ...emptyPlan, tests: { 'lsp/standard-features.test.ts': 'lsp/language-features' } };
    expect(Object.fromEntries(expandedMoves(plan, ['test/lsp/standard-features.test.ts']).moves)).toEqual({
      'test/lsp/standard-features.test.ts': 'test/lsp/language-features/standard-features.test.ts',
    });
  });

  it('names a file the plan lists that does not exist', () => {
    const plan = { ...emptyPlan, files: { vocabulary: ['semantic/gone'] } };
    expect(expandedMoves(plan, []).problems).toEqual(['src/semantic/gone.ts: listed by the plan, not found']);
  });

  it('takes a file already at its destination for a move done, so a plan replays after a lot', () => {
    const plan = { ...emptyPlan, files: { vocabulary: ['semantic/phrase'] }, tests: { 'semantic/types-loaded.test.ts': 'runtime/steps' } };
    const { moves, problems } = expandedMoves(plan, ['src/vocabulary/phrase.ts', 'test/runtime/steps/types-loaded.test.ts']);
    expect(problems).toEqual([]);
    expect(moves.size).toBe(0);
  });

  it('names a file the plan sends to two places', () => {
    const plan = { ...emptyPlan, files: { vocabulary: ['semantic/phrase'], 'runtime/steps': ['semantic/phrase'] } };
    expect(expandedMoves(plan, ['src/semantic/phrase.ts']).problems).toEqual(['src/semantic/phrase.ts: sent to two places']);
  });

  it('names two files sent to the same place', () => {
    const plan = { ...emptyPlan, files: { vocabulary: ['semantic/infra', 'analysis/infra'] } };
    expect(expandedMoves(plan, ['src/semantic/infra.ts', 'src/analysis/infra.ts']).problems).toEqual([
      'src/vocabulary/infra.ts: the destination of src/semantic/infra.ts and src/analysis/infra.ts',
    ]);
  });

  it('names a destination already taken by a file that stays', () => {
    const plan = { ...emptyPlan, files: { analysis: ['semantic/matcher'] } };
    expect(expandedMoves(plan, ['src/semantic/matcher.ts', 'src/analysis/matcher.ts']).problems).toEqual([
      'src/analysis/matcher.ts: the destination of src/semantic/matcher.ts, already taken',
    ]);
  });
});

describe('the moves of one lot', () => {
  it('keeps the sources and tests whose destination lies under the folders named', () => {
    const moves = new Map([
      ['src/semantic/phrase.ts', 'src/vocabulary/steps/phrase.ts'],
      ['test/semantic/phrase.test.ts', 'test/vocabulary/steps/phrase.test.ts'],
      ['src/semantic/actor.ts', 'src/runtime/actors/actor.ts'],
      ['src/semantics-glob.ts', 'src/configuration/project/semantics-glob.ts'],
    ]);
    expect(Object.fromEntries(movesInto(moves, ['vocabulary', 'configuration']))).toEqual({
      'src/semantic/phrase.ts': 'src/vocabulary/steps/phrase.ts',
      'test/semantic/phrase.test.ts': 'test/vocabulary/steps/phrase.test.ts',
      'src/semantics-glob.ts': 'src/configuration/project/semantics-glob.ts',
    });
  });

  it('does not take a folder for another that merely starts the same', () => {
    expect(movesInto(new Map([['src/cli/a.ts', 'src/client/a.ts']]), ['cli']).size).toBe(0);
  });
});
