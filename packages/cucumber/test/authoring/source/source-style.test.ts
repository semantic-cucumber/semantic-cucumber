import { describe, expect, it } from 'vitest';
import { quoted, sourceStyleOf } from '../../../src/authoring/source/source-style';

describe('the style a source is written in', () => {
  it('reads its indentation and the quotes it uses most', () => {
    expect(sourceStyleOf('import { x } from "y";\n\nconst z = {\n    a: "b",\n};\n')).toEqual({ indent: '    ', quote: '"' });
  });

  it('keeps the style given for what the source does not show', () => {
    expect(sourceStyleOf('', { indent: '\t', quote: '"' })).toEqual({ indent: '\t', quote: '"' });
  });

  it('writes a string literal in its quotes, the quote escaped', () => {
    expect(quoted("Read a customer's account", { indent: '  ', quote: "'" })).toBe("'Read a customer\\'s account'");
  });
});
