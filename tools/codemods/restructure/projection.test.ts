import { describe, expect, it } from 'vitest';
import { projectedPath, testsLeftBehind } from './projection';

const moves = new Map([
  ['src/lsp/hover.ts', 'src/lsp/language-features/hover.ts'],
  ['test/lsp/hover.test.ts', 'test/lsp/language-features/hover.test.ts'],
]);

describe('the place of a file once the plan is applied', () => {
  it('is its destination when it moves, its place when it stays', () => {
    expect(projectedPath('src/lsp/hover.ts', moves)).toBe('src/lsp/language-features/hover.ts');
    expect(projectedPath('src/lsp/server.ts', moves)).toBe('src/lsp/server.ts');
  });
});

describe('the tests the plan leaves in a folder whose sources all left', () => {
  it('names a test staying beside no source', () => {
    const files = ['src/lsp/hover.ts', 'test/lsp/hover.test.ts', 'test/lsp/standard-features.test.ts'];
    expect(testsLeftBehind(files, moves)).toEqual(['test/lsp/standard-features.test.ts']);
  });

  it('leaves alone a test whose folder still holds sources', () => {
    const files = ['src/lsp/hover.ts', 'src/lsp/server.ts', 'test/lsp/standard-features.test.ts'];
    expect(testsLeftBehind(files, moves)).toEqual([]);
  });

  it('leaves alone a test folder that never mirrored the sources', () => {
    expect(testsLeftBehind(['src/lsp/hover.ts', 'test/cli-scenarios/init.integration.test.ts'], moves)).toEqual([]);
  });
});
