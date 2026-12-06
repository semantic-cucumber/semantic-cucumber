import { describe, expect, it } from 'vitest';
import { matchingProducts } from '../../common/src/search';

const product = (name: string) => ({ sku: name.toLowerCase().replace(/ /g, '-'), name, category: 'lamps', price: 100 });
const lamps = [product('Desk lamp'), product('Desk lamp mini'), product('Floor lamp'), product('Reading light')];

describe('the products suggested for a search', () => {
  it('keeps the names holding the term, whatever the case', () => {
    expect(matchingProducts(lamps, 'DESK').map((found) => found.name)).toEqual(['Desk lamp', 'Desk lamp mini']);
  });

  it('finds the term inside a name', () => {
    expect(matchingProducts(lamps, 'lamp').map((found) => found.name)).toEqual(['Desk lamp', 'Desk lamp mini', 'Floor lamp']);
  });

  it('suggests nothing without a term', () => {
    expect(matchingProducts(lamps, '   ')).toEqual([]);
  });
});
