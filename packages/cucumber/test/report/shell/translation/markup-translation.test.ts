import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { markupTranslatorOf } from '../../../../src/report/shell/translation/markup-translation';

const translate = createTranslator(CATALOGS.en, 'en') as never;
const saidMarkup = markupTranslatorOf(translate, 'en');

describe('a text of the catalog that carries its own markup', () => {
  it('keeps the markup of the catalog and escapes the data it is given', () => {
    expect(saidMarkup({ key: 'apis.contextOne', params: { name: '<Ada & co>' } })).toBe('Context: <b>&lt;Ada &amp; co&gt;</b>');
  });

  it('escapes a plain text, which carries no markup of its own', () => {
    expect(saidMarkup('a < b')).toBe('a &lt; b');
  });

  it('escapes a list, which carries no markup of its own', () => {
    expect(saidMarkup({ list: ['a < b', 'c'], as: 'comma' })).toBe('a &lt; b, c');
  });
});
