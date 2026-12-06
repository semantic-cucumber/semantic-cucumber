import { describe, expect, it } from 'vitest';
import { frenchComments, frenchIdentifiers, frenchLiterals, frenchTestTitles, readsAsFrench, stringLiterals } from './french-literals';

describe('stringLiterals', () => {
  it('reads single-quoted, double-quoted and template strings, with their line', () => {
    const source = "const a = 'one';\nconst b = \"two\";\nconst c = `three`;";

    expect(stringLiterals(source)).toEqual([
      { line: 1, text: 'one' },
      { line: 2, text: 'two' },
      { line: 3, text: 'three' },
    ]);
  });

  it('skips line and block comments', () => {
    const source = "// 'not a string'\n/* \"nor this\" */\nconst kept = 'kept';";

    expect(stringLiterals(source)).toEqual([{ line: 3, text: 'kept' }]);
  });

  it('reads a template substitution as code, and its own strings apart', () => {
    const source = "const message = `Hello ${name ?? 'stranger'}, welcome`;";

    expect(stringLiterals(source)).toEqual([
      { line: 1, text: 'stranger' },
      { line: 1, text: 'Hello ${}, welcome' },
    ]);
  });

  it('skips a regular expression, even one holding quotes', () => {
    const source = "const quote = /['\"`]/g;\n// a comment's apostrophe\nconst kept = 'kept';";

    expect(stringLiterals(source)).toEqual([{ line: 3, text: 'kept' }]);
  });

  it('tells a division from a regular expression', () => {
    expect(stringLiterals("const half = total / 2; const label = 'a/b';")).toEqual([{ line: 1, text: 'a/b' }]);
  });

  it('does not stop on an escaped apostrophe', () => {
    expect(stringLiterals("const text = 'it\\'s fine';")).toEqual([{ line: 1, text: "it\\'s fine" }]);
  });
});

describe('frenchLiterals', () => {
  it('reports an accented string or one in French quotes', () => {
    const source = "throw new Error(`« ${name} » n'a été présenté par aucune step`);\nconst ok = 'All good';";

    expect(frenchLiterals(source).map((literal) => literal.line)).toEqual([1]);
  });

  it('reports a French phrase written without accent, by its small words', () => {
    expect(frenchLiterals("const UNTAGGED = '(sans tag)'; const b = 'rien pour les routes';").map((literal) => literal.text)).toEqual(['(sans tag)', 'rien pour les routes']);
  });

  it('leaves alone an English phrase, a lone French word kept as data, and a CSS name', () => {
    expect(frenchLiterals("['le', 'des']; 'the routes of a tag'; 'IBM Plex Sans, sans-serif'; 'et al.'")).toEqual([]);
  });

  it('does not report a French comment', () => {
    expect(frenchLiterals("// Un commentaire accentué : déjà vu\nconst ok = 'fine';")).toEqual([]);
  });
});

describe('frenchComments', () => {
  it('reports a line or block comment in French, with its line', () => {
    const source = "const a = 1;\n// déjà vu\n/**\n * Expliqué ici.\n */\n// fine";

    expect(frenchComments(source).map((comment) => comment.line)).toEqual([2, 3]);
  });

  it('does not take guillemets alone for French', () => {
    expect(frenchComments('// the container reads dialog « Edit task »')).toEqual([]);
  });

  it('does not take a string for a comment', () => {
    expect(frenchComments("const url = 'http://déjà.example/path';")).toEqual([]);
  });
});

describe('frenchIdentifiers', () => {
  it('reports an accented identifier, not the code around it', () => {
    const source = "const trouvés = [];\nconst found = trouvés.length;\nconst text = 'déjà';";

    expect(frenchIdentifiers(source)).toEqual([
      { line: 1, text: 'trouvés' },
      { line: 2, text: 'trouvés' },
    ]);
  });
});

describe('frenchTestTitles', () => {
  it('reports a French test title and leaves French test data alone', () => {
    const source = "describe('le rapport', () => {\n  it.each([1])('rend le rôle %s', () => {\n    expect(label).toBe('Contextes — rôle');\n  });\n  it('keeps English', () => {});\n});";

    expect(frenchTestTitles(source).map((title) => title.line)).toEqual([1, 2]);
  });

  it('reads a describe title with an accent, or without one', () => {
    expect(frenchTestTitles("describe('la langue du code', () => {});\ntest(`déjà`, () => {});").map((title) => title.text)).toEqual(['la langue du code', 'déjà']);
  });
});

describe('readsAsFrench', () => {
  it('recognizes accents and French quotes, not English', () => {
    expect(readsAsFrench('déclaré')).toBe(true);
    expect(readsAsFrench('« name »')).toBe(true);
    expect(readsAsFrench('declared "name"')).toBe(false);
  });
});
