import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { purposeOf } from '../../../src/entry-points/lsp/workspace/step-purpose';

describe('what the editor says a semantic step does', () => {
  it('names the conditions of the browser a Given.BrowserIs sets, in each language', () => {
    expect(purposeOf('context', 'BrowserIs', [], createTranslator(CATALOGS.en, 'en'))).toBe('Browser conditions');
    expect(purposeOf('context', 'BrowserIs', [], createTranslator(CATALOGS.fr, 'fr'))).toBe('Conditions du navigateur');
  });
});
