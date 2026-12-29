import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../src/i18n';
import { OPERATIONS_BY_KEYWORD, writtenNameOf, type Keyword } from '../../src/vocabulary/steps/convention';

const purposes = (Object.keys(OPERATIONS_BY_KEYWORD) as Keyword[]).flatMap((keyword) =>
  OPERATIONS_BY_KEYWORD[keyword].map((operation) => `editor.purpose.${keyword}.${writtenNameOf(operation)}`),
);

describe('what the editor says a step is for', () => {
  it.each(['en', 'fr'] as const)('has words for every operation a keyword offers, in %s', (locale) => {
    const catalog = CATALOGS[locale] as Readonly<Record<string, string>>;

    expect(purposes.filter((key) => !catalog[key])).toEqual([]);
  });
});
