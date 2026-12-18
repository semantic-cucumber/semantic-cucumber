import { describe, expect, it } from 'vitest';
import { markdownCode, markdownText } from '../../../../src/entry-points/lsp/workspace/markdown-text';

describe('a value of the project shown as text in a hover', () => {
  it('stays as it is written when it opens no Markdown syntax, a path included', () => {
    expect(markdownText('Marie')).toBe('Marie');
    expect(markdownText('test/integration/semantics/orders.ts:12')).toBe('test/integration/semantics/orders.ts:12');
  });

  it('can form no link, emphasis nor autolink', () => {
    expect(markdownText('[the list](command:evil)')).toBe('\\[the list\\]\\(command:evil\\)');
    expect(markdownText('<command:evil>')).toBe('\\<command:evil\\>');
    expect(markdownText('*Marie*_')).toBe('\\*Marie\\*\\_');
  });

  it('stays on its line', () => {
    expect(markdownText('Marie\n\n# heading')).toBe('Marie \\# heading');
  });
});

describe('a value of the project shown as code in a hover', () => {
  it('is set between backquotes', () => {
    expect(markdownCode('GET /v1/orders')).toBe('`GET /v1/orders`');
  });

  it('cannot close its code span, whatever backquotes it holds', () => {
    expect(markdownCode('a`b')).toBe('``a`b``');
    expect(markdownCode('`[x](command:evil)')).toBe('`` `[x](command:evil) ``');
  });

  it('stays on its line', () => {
    expect(markdownCode('orders\n\ntopic')).toBe('`orders topic`');
  });
});
