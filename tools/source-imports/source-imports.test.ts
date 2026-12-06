import { describe, expect, it } from 'vitest';
import { importedFiles } from './source-imports';

const existing = new Set(['src/lsp/hover.ts', 'src/lsp/locations.ts', 'src/sequence/index.ts']);

describe('the files a file imports', () => {
  it('lists the files its relative imports resolve to, once each, packages and unresolved paths left out', () => {
    const text = ["import { a } from './hover';", "import { b } from './hover';", "import { c } from 'vitest';", "export * from '../sequence';", "import { d } from './gone';"].join('\n');
    expect(importedFiles(text, 'src/lsp/locations.ts', (file) => existing.has(file))).toEqual(['src/lsp/hover.ts', 'src/sequence/index.ts']);
  });
});
