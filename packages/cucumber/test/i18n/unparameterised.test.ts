import { describe, expect, it } from 'vitest';
import { CATALOGS, createTranslator, type MessageKey } from '../../src/i18n';

// The report renders these without parameters: a `{actor}` quoted from a Cucumber expression must be written `{{actor}}`,
// or the whole view fails to render.
const RENDERED_WITHOUT_PARAMETERS = /^incomplete\.(example|explain|familyExplain)\./;

describe('the messages the report renders without parameters', () => {
  it.each(Object.keys(CATALOGS))('render in %s without asking for one', (language) => {
    const catalog = CATALOGS[language as keyof typeof CATALOGS];
    const translate = createTranslator(catalog, language);
    const keys = Object.keys(catalog).filter((key) => RENDERED_WITHOUT_PARAMETERS.test(key)) as MessageKey[];
    const failing = keys.filter((key) => {
      try {
        translate(key);
        return false;
      } catch {
        return true;
      }
    });

    expect(keys.length).toBeGreaterThan(0);
    expect(failing).toEqual([]);
  });
});
