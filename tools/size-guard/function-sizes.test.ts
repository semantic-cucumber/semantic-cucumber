import { describe, expect, it } from 'vitest';
import { functionSizeProblems, measureFunctions } from './function-sizes';
import type { SizeBaseline } from './size-ratchet';

const THRESHOLD = 60;
const body = (lines: number) => Array.from({ length: lines - 2 }, (_, index) => `  const value${index} = ${index};`).join('\n');
const functionOf = (name: string, lines: number) => `export function ${name}() {\n${body(lines)}\n}\n`;

describe('the size of the functions of a source', () => {
  it('measures each named function, method and arrow held in a constant, from its first line to its last', () => {
    const source = `${functionOf('short', 3)}export class Store {\n  read() {\n    return 1;\n  }\n}\nconst run = () => {\n  return 2;\n};\n`;

    expect(measureFunctions('src/store.ts', source)).toEqual([
      { key: 'src/store.ts › short', file: 'src/store.ts', line: 1, lines: 3 },
      { key: 'src/store.ts › Store.read', file: 'src/store.ts', line: 5, lines: 3 },
      { key: 'src/store.ts › run', file: 'src/store.ts', line: 9, lines: 3 },
    ]);
  });

  it('names a function inside another by both, and two of the same name apart', () => {
    const source = 'function outer() {\n  const inner = () => 1;\n  return inner;\n}\nfunction other() {\n  const inner = () => 2;\n  const again = () => {\n    const inner = () => 3;\n  };\n}\n';

    expect(measureFunctions('src/a.ts', source).map((measured) => measured.key)).toEqual([
      'src/a.ts › outer',
      'src/a.ts › outer.inner',
      'src/a.ts › other',
      'src/a.ts › other.inner',
      'src/a.ts › other.again',
      'src/a.ts › other.again.inner',
    ]);
  });
});

describe('the ratchet on the size of the functions', () => {
  const measuredOf = (source: string) => measureFunctions('src/a.ts', source);

  it('refuses a new function past the threshold, naming its file, line and size', () => {
    expect(functionSizeProblems(measuredOf(functionOf('long', 90)), {}, THRESHOLD)).toEqual([
      'src/a.ts:1  long: 90 lines, past the 60 allowed — cut it in smaller functions',
    ]);
  });

  it('lets the same function through once cut under the threshold', () => {
    expect(functionSizeProblems(measuredOf(functionOf('long', 50)), {}, THRESHOLD)).toEqual([]);
  });

  it('lets a function of the baseline keep its size or shrink, never grow', () => {
    const baseline: SizeBaseline = { 'src/a.ts › long': 90 };

    expect([
      functionSizeProblems(measuredOf(functionOf('long', 90)), baseline, THRESHOLD),
      functionSizeProblems(measuredOf(functionOf('long', 80)), baseline, THRESHOLD),
      functionSizeProblems(measuredOf(functionOf('long', 95)), baseline, THRESHOLD),
    ]).toEqual([[], [], ['src/a.ts:1  long: 95 lines, 5 more than the 90 the baseline allows — it may only shrink']]);
  });

  it('asks a function back under the threshold, or gone, to leave the baseline', () => {
    const baseline: SizeBaseline = { 'src/a.ts › long': 90, 'src/a.ts › gone': 70 };

    expect(functionSizeProblems(measuredOf(functionOf('long', 40)), baseline, THRESHOLD)).toEqual([
      'src/a.ts › long: 40 lines now — remove it from the baseline',
      'src/a.ts › gone: no longer found — remove it from the baseline',
    ]);
  });
});
