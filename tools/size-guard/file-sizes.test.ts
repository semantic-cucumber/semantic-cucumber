import { describe, expect, it } from 'vitest';
import { fileSizeProblems, measureFile } from './file-sizes';
import type { SizeBaseline } from './size-ratchet';

const THRESHOLD = 500;
const sourceOf = (lines: number) => `${Array.from({ length: lines }, (_, index) => `export const value${index} = ${index};`).join('\n')}\n`;

describe('the size of a source file', () => {
  it('counts its lines, the newline that ends the last one not counting as another', () => {
    expect([measureFile('src/a.ts', 'const a = 1;\nconst b = 2;\n'), measureFile('src/b.ts', 'const a = 1;\nconst b = 2;')]).toEqual([
      { key: 'src/a.ts', file: 'src/a.ts', lines: 2 },
      { key: 'src/b.ts', file: 'src/b.ts', lines: 2 },
    ]);
  });
});

describe('the ratchet on the size of the files', () => {
  const measuredOf = (lines: number) => [measureFile('src/a.ts', sourceOf(lines))];

  it('refuses a new file past the threshold, naming it and its size', () => {
    expect(fileSizeProblems(measuredOf(620), {}, THRESHOLD)).toEqual(['src/a.ts: 620 lines, past the 500 allowed — split it into modules, one per responsibility']);
  });

  it('lets a file of the baseline keep its size or shrink, never grow', () => {
    const baseline: SizeBaseline = { 'src/a.ts': 700 };

    expect([fileSizeProblems(measuredOf(700), baseline, THRESHOLD), fileSizeProblems(measuredOf(650), baseline, THRESHOLD), fileSizeProblems(measuredOf(710), baseline, THRESHOLD)]).toEqual([
      [],
      [],
      ['src/a.ts: 710 lines, 10 more than the 700 the baseline allows — it may only shrink'],
    ]);
  });

  it('asks a file back under the threshold, or gone, to leave the baseline', () => {
    const baseline: SizeBaseline = { 'src/a.ts': 700, 'src/gone.ts': 800 };

    expect(fileSizeProblems(measuredOf(300), baseline, THRESHOLD)).toEqual([
      'src/a.ts: 300 lines now — remove it from the baseline',
      'src/gone.ts: no longer found — remove it from the baseline',
    ]);
  });
});
