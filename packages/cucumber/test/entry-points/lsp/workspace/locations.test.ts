import { describe, expect, it } from 'vitest';
import { fileLink } from '../../../../src/entry-points/lsp/workspace/locations';

describe('a link to a line of a file, in a hover', () => {
  it('leads to that file even when its path holds parentheses', () => {
    expect(fileLink('/shop', '/shop/steps/orders (old).ts', 2)).toBe('[steps/orders \\(old\\).ts](file:///shop/steps/orders%20%28old%29.ts#L3)');
  });
});
