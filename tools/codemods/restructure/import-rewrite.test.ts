import { describe, expect, it } from 'vitest';
import { rewrittenImports } from './import-rewrite';

const existing = new Set([
  'src/lsp/hover.ts',
  'src/lsp/locations.ts',
  'src/sequence/index.ts',
  'src/report/page.css',
  'src/semantic/phrase.ts',
  'test/lsp/hover.test.ts',
]);

const moves = new Map([
  ['src/lsp/hover.ts', 'src/lsp/language-features/hover.ts'],
  ['src/sequence/index.ts', 'src/model/sequence/index.ts'],
  ['src/semantic/phrase.ts', 'src/vocabulary/phrase.ts'],
  ['test/lsp/hover.test.ts', 'test/lsp/language-features/hover.test.ts'],
]);

function rewrite(text: string, importer: { before: string; after: string }): string {
  return rewrittenImports(text, { importerBefore: importer.before, importerAfter: importer.after, fileExists: (file) => existing.has(file), movedTo: (file) => moves.get(file) ?? file });
}

const stays = (file: string) => ({ before: file, after: file });

describe('the imports of a file once the files have moved', () => {
  it('points an import at the new place of the file it names', () => {
    expect(rewrite("import { phrase } from '../semantic/phrase';", stays('src/lsp/locations.ts'))).toBe("import { phrase } from '../vocabulary/phrase';");
  });

  it('starts from the new place of the importing file when it moves too', () => {
    expect(rewrite("import { locations } from './locations';", { before: 'src/lsp/hover.ts', after: 'src/lsp/language-features/hover.ts' })).toBe(
      "import { locations } from '../locations';",
    );
  });

  it('keeps a folder import as a folder import', () => {
    expect(rewrite("export * from '../sequence';", stays('src/lsp/locations.ts'))).toBe("export * from '../model/sequence';");
  });

  it('keeps the extension a specifier wrote, a stylesheet included', () => {
    expect(rewrite("import sheet from '../report/page.css';", { before: 'src/lsp/hover.ts', after: 'src/lsp/language-features/hover.ts' })).toBe(
      "import sheet from '../../report/page.css';",
    );
  });

  it('rewrites dynamic imports, requires and the paths a test mocks', () => {
    const text = ["await import('../semantic/phrase');", "require('../semantic/phrase');", "vi.mock('../semantic/phrase');"].join('\n');
    expect(rewrite(text, stays('src/lsp/locations.ts'))).toBe(["await import('../vocabulary/phrase');", "require('../vocabulary/phrase');", "vi.mock('../vocabulary/phrase');"].join('\n'));
  });

  it('rewrites the module a declaration augments', () => {
    expect(rewrite("declare module '../semantic/phrase' {", stays('src/lsp/locations.ts'))).toBe("declare module '../vocabulary/phrase' {");
  });

  it('rewrites an import written over several lines', () => {
    expect(rewrite("import {\n  phrase,\n} from '../semantic/phrase';", stays('src/lsp/locations.ts'))).toBe("import {\n  phrase,\n} from '../vocabulary/phrase';");
  });

  it('leaves a package import and an import it cannot resolve as they are', () => {
    const text = "import { describe } from 'vitest';\nimport { gone } from './nowhere';";
    expect(rewrite(text, { before: 'src/lsp/hover.ts', after: 'src/lsp/language-features/hover.ts' })).toBe(text);
  });

  it('follows a test into its new folder', () => {
    expect(rewrite("import { hover } from '../../src/lsp/hover';", { before: 'test/lsp/hover.test.ts', after: 'test/lsp/language-features/hover.test.ts' })).toBe(
      "import { hover } from '../../../src/lsp/language-features/hover';",
    );
  });

  it('leaves the text untouched when nothing it imports has moved', () => {
    const text = "import { locations } from './locations';";
    expect(rewrite(text, stays('src/lsp/locations.ts'))).toBe(text);
  });
});
