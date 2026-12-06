import { describe, expect, it } from 'vitest';
import { offeredCategory, relatedProducts } from '../../common/src/catalog-api';

describe('the category a link opens the catalog on', () => {
  it('is the one the link names', () => {
    expect(offeredCategory('chairs')).toBe('chairs');
  });

  it('is the first one when the link names none, or one the storefront does not offer', () => {
    expect(offeredCategory(null)).toBe('lamps');
    expect(offeredCategory('boats')).toBe('lamps');
  });
});

describe('what the product page suggests beside a product', () => {
  const lamp = (sku: string) => ({ sku, name: sku, category: 'lamps', price: 1000 });

  it('is the other products of its category, never the product itself', () => {
    expect(relatedProducts([lamp('a'), lamp('b'), lamp('c')], lamp('b')).map((product) => product.sku)).toEqual(['a', 'c']);
  });

  it('is four of them at most', () => {
    expect(relatedProducts(['a', 'b', 'c', 'd', 'e', 'f'].map(lamp), lamp('a'))).toHaveLength(4);
  });
});
