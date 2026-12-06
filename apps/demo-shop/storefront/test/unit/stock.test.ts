import { afterEach, describe, expect, it, vi } from 'vitest';
import { availabilityOf, outOfStockNotice, stockOf } from '../../common/src/inventory-api';
import { isEmailAddress } from '../../common/src/notifications-api';

describe("a product's availability", () => {
  it('is in stock when inventory has some left', () => {
    expect(availabilityOf([{ sku: 'desk-lamp', available: 3 }], 'desk-lamp')).toEqual({ inStock: true, expectedBack: null });
  });

  it('is out of stock when inventory has none left, with the date it is expected back', () => {
    expect(availabilityOf([{ sku: 'desk-lamp', available: 0, expectedBack: '2026-11-02' }], 'desk-lamp')).toEqual({ inStock: false, expectedBack: '2026-11-02' });
    expect(availabilityOf([{ sku: 'desk-lamp', available: 0 }], 'desk-lamp')).toEqual({ inStock: false, expectedBack: null });
  });

  it('is in stock when inventory says nothing of the product, or did not answer', () => {
    expect(availabilityOf([{ sku: 'floor-lamp', available: 0 }], 'desk-lamp').inStock).toBe(true);
    expect(availabilityOf(null, 'desk-lamp').inStock).toBe(true);
  });
});

describe('what the product page says of a product out of stock', () => {
  it('gives the day it is expected back', () => {
    expect(outOfStockNotice({ inStock: false, expectedBack: '2026-11-02' })).toBe('Out of stock · expected back on 2 November');
  });

  it('says only that it is out of stock without a date, or with a date it cannot read', () => {
    expect(outOfStockNotice({ inStock: false, expectedBack: null })).toBe('Out of stock');
    expect(outOfStockNotice({ inStock: false, expectedBack: 'soon' })).toBe('Out of stock');
  });
});

describe('the reading of the stock', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks inventory once for all the products of a page', async () => {
    const fetcher = vi.fn(async () => new Response('[]', { headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetcher);
    await stockOf(['desk-lamp', 'floor lamp']);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect((fetcher.mock.calls[0] as unknown as [string])[0]).toBe('/api/inventory/stock?skus=desk-lamp,floor%20lamp');
  });
});

describe('an e-mail address typed for an alert', () => {
  it('is taken when it looks like one', () => {
    expect(isEmailAddress('alice@demo-shop.test')).toBe(true);
    expect(isEmailAddress('  alice@demo-shop.test ')).toBe(true);
  });

  it('is refused when it is not', () => {
    expect(isEmailAddress('')).toBe(false);
    expect(isEmailAddress('alice')).toBe(false);
    expect(isEmailAddress('alice@demo')).toBe(false);
    expect(isEmailAddress('alice @demo-shop.test')).toBe(false);
  });
});
