import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SOURCES = path.resolve(__dirname, '../../../../../src');
const JUDGE = 'model/judgements/project/migration/unverified-effects.ts';

// Each of them shows or counts what a scenario moved, and none calls it unverified. A view that judges reads
// `unverifiedEffectsOf` and `unjudgedEffectsOf`: five screens once read the fact in their place, and called
// unverified what a scenario that failed had left before reaching its checks.
const READ_WHAT_MOVED_WITHOUT_JUDGING = [
  'entry-points/lsp/views/box-view.ts',
  'entry-points/lsp/views/sequence-view.ts',
  'model/facts/run/measured-effects.ts',
  'model/sequence/sequence-views.ts',
  'report/pages/run-report/back/explorer/screens/incomplete/incomplete-list.ts',
  'report/pages/run-report/back/explorer/screens/scenario/box/box-stage.ts',
  'report/pages/run-report/back/explorer/screens/scenario/box/scenario-head.ts',
  'report/pages/run-report/back/explorer/screens/scenario/script/script-view.ts',
  'report/pages/run-report/back/explorer/screens/scenario/sequence/sequence-screen-view.ts',
];

function sourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(file);
    return /\.tsx?$/u.test(entry.name) ? [file] : [];
  });
}

function readersOfTheFact(): string[] {
  return sourceFiles(SOURCES)
    .filter((file) => /\.silentEffects\b/u.test(fs.readFileSync(file, 'utf8')))
    .map((file) => path.relative(SOURCES, file).split(path.sep).join('/'))
    .sort();
}

describe('what a run left with no phrase consulting it', () => {
  it('is judged in one module, and read as a fact only where nothing is called unverified', () => {
    expect(readersOfTheFact()).toEqual([JUDGE, ...READ_WHAT_MOVED_WITHOUT_JUDGING].sort());
  });
});
