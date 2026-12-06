import { describe, expect, it } from 'vitest';

import { packagingOf, toOrder } from '../../src/order-packaging.ts';

describe('the packaging of an order', () => {
  it('is stored as a word, gift wrapped or plain', () => {
    expect(packagingOf({ giftWrap: true })).toBe('GIFT_WRAPPED');
    expect(packagingOf({ giftWrap: false })).toBe('PLAIN');
  });

  it('reads back as the gift wrapping the customer chose', () => {
    const stored = { id: 'o-1', customer: 'alice@demo-shop.test', sku: 'mug-blue', quantity: 1, status: 'CONFIRMED' as const, unitPrice: 1290 };
    expect(toOrder({ ...stored, packaging: 'GIFT_WRAPPED' })).toEqual({ ...stored, giftWrap: true });
    expect(toOrder({ ...stored, packaging: 'PLAIN' })).toEqual({ ...stored, giftWrap: false });
  });
});
