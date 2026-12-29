import { describe, expect, it } from 'vitest';
import { readConstantValues } from '../../../src/analysis/sources/constant-values';

const read = (expression: string) => readConstantValues(expression, '/suite/steps.ts');

describe('reading a value written in a suite', () => {
  it.each(["'the query as asked'", "'a price that satisfies everyone'", '"shown as a list"'])('keeps the words of %s', (written) => {
    expect(read(written)).toEqual({ kind: 'values', values: [written.slice(1, -1)] });
  });

  it.each([
    ["'open' as const", 'open'],
    ["'open' as 'open' | 'closed'", 'open'],
    ["('open' satisfies Status)", 'open'],
    ["'sold as new' as const", 'sold as new'],
  ])('leaves out the type asserted in %s', (written, value) => {
    expect(read(written)).toEqual({ kind: 'values', values: [value] });
  });

  it.each([
    ['`open` as const', ['open']],
    ['(`open`) as const', ['open']],
    ['`open` satisfies Status', ['open']],
    ['[`open`, `closed`] as const', ['open', 'closed']],
    ["['open' as const, 'sold-out']", ['open', 'sold-out']],
  ])('reads every value of %s', (written, values) => {
    expect(read(written)).toEqual({ kind: 'values', values });
  });
});
