import { describe, expect, it } from 'vitest';

import { createProduct, parseProduct } from '../../src/product-creation.ts';
import { blueMug, InMemoryCatalog } from './in-memory-catalog.ts';

const valid = { sku: 'mug-green', name: ' Green mug ', category: 'mugs', price: 990 };

describe('reading a new product', () => {
  it('keeps the product with its name trimmed and its price in cents', () => {
    expect(parseProduct(valid)).toEqual({ request: { sku: 'mug-green', name: 'Green mug', category: 'mugs', price: 990 } });
  });

  it('keeps its photos and its trimmed description when given', () => {
    expect(parseProduct({ ...valid, images: ['/a.webp'], description: ' Warm. ' })).toEqual({
      request: { sku: 'mug-green', name: 'Green mug', category: 'mugs', price: 990, images: ['/a.webp'], description: 'Warm.' },
    });
  });

  it.each([
    ['photos that are not a list of addresses', { ...valid, images: [''] }],
    ['a description that is not a text', { ...valid, description: 4 }],
    ['a SKU that is not lower-case words joined by dashes', { ...valid, sku: 'Mug Green' }],
    ['a price of zero', { ...valid, price: 0 }],
    ['a negative price', { ...valid, price: -5 }],
    ['a price that is not a whole number of cents', { ...valid, price: 9.9 }],
    ['a missing category', { ...valid, category: '' }],
  ])('refuses %s', (_label, body) => {
    expect(parseProduct(body)).toHaveProperty('error');
  });
});

describe('creating a product', () => {
  it('records it as a draft, out of the catalogue', async () => {
    const catalog = new InMemoryCatalog();

    const outcome = await createProduct({ sku: 'mug-green', name: 'Green mug', category: 'mugs', price: 990 }, catalog);

    expect(outcome).toEqual({ product: { sku: 'mug-green', name: 'Green mug', category: 'mugs', price: 990, status: 'DRAFT' } });
    expect(await catalog.onSaleIn('mugs')).toEqual([]);
  });

  it('refuses a SKU that already exists, without touching the product', async () => {
    const catalog = new InMemoryCatalog();
    await catalog.insert(blueMug);

    expect(await createProduct({ ...blueMug, name: 'Other' }, catalog)).toEqual({ skuTaken: true });
    expect(catalog.products.get('mug-blue')).toEqual(blueMug);
  });
});
