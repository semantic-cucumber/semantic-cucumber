import { describe, expect, it } from 'vitest';
import { CATALOGS, SUPPORTED_LOCALES, catalogDifferences, type Catalog } from '../../src/i18n';

describe('catalogDifferences', () => {
  const reference = {
    title: 'Report',
    pages: { one: '{count} page', other: '{count} pages' },
    covered: '{touched} of {seen}',
  } satisfies Catalog;

  it('reports nothing for a complete translation, whatever the order of its parameters', () => {
    const translation = { title: 'Rapport', pages: { one: '{count} page', other: '{count} pages' }, covered: '{seen} : {touched}' };
    expect(catalogDifferences(reference, translation)).toEqual([]);
  });

  it('does not take a literal brace for a parameter', () => {
    const quoting = { example: 'When({{actor}} acts)' };
    expect(catalogDifferences(quoting, { example: 'Quand ({{actor}} agit)' })).toEqual([]);
  });

  it('reports a missing key and a key unknown to the reference', () => {
    const translation = { title: 'Rapport', pages: { other: '{count} pages' }, extra: 'En trop' };
    expect(catalogDifferences(reference, translation)).toEqual(['"covered" is missing', '"extra" is unknown to the reference']);
  });

  it('reports a plural message translated as a singular', () => {
    const translation = { title: 'Rapport', pages: '{count} pages', covered: '{touched} sur {seen}' };
    expect(catalogDifferences(reference, translation)).toEqual(['"pages" is plural in the reference']);
  });

  it('reports a lost or misspelled parameter', () => {
    const translation = { title: 'Rapport', pages: { other: '{count} pages' }, covered: '{touched} sur {vu}' };
    expect(catalogDifferences(reference, translation)).toEqual([
      '"covered" lacks the placeholder {seen}',
      '"covered" has the unknown placeholder {vu}',
    ]);
  });
});

describe('the shipped catalogs', () => {
  it.each(SUPPORTED_LOCALES.filter((locale) => locale !== 'en'))('%s translates every English key, parameters included', (locale) => {
    expect(catalogDifferences(CATALOGS.en, CATALOGS[locale])).toEqual([]);
  });
});
