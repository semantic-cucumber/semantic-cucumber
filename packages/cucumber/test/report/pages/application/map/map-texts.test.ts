import { describe, expect, it } from 'vitest';
import { textsTranslated } from '../../../../../src/report/pages/application/map/map-texts';
import { catalogText, type CatalogText, type Listed } from '../../../../../src/support/view-text';

const wording = (text: CatalogText | Listed): string => {
  const count = 'key' in text ? text.params?.['count'] : undefined;
  return `HTTP/2 · ${String(count)} calls of 2 services`;
};

describe('a counted wording translated for the map', () => {
  it('leaves {count} where the catalog writes the count, and only there', () => {
    expect(textsTranslated({ counted: catalogText('exchange.holes.count', { count: 2 }) }, wording)).toBe('HTTP/2 · {count} calls of 2 services');
  });
});
