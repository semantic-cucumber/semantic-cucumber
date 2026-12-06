import { describe, expect, it } from 'vitest';

import { parseReleaseRequest } from '../../src/release-stock.ts';

describe('reading a release of stock', () => {
  it('keeps the order, the sku and the quantity to give back', () => {
    expect(parseReleaseRequest({ orderId: 'o-1', sku: 'mug-blue', quantity: 2 })).toEqual({
      request: { orderId: 'o-1', sku: 'mug-blue', quantity: 2 },
    });
  });

  it.each([
    ['no object', null, 'The release must be a JSON object.'],
    ['no order', { sku: 'mug-blue', quantity: 1 }, 'orderId is required.'],
    ['no sku', { orderId: 'o-1', quantity: 1 }, 'sku is required.'],
    ['a quantity of zero', { orderId: 'o-1', sku: 'mug-blue', quantity: 0 }, 'quantity must be a positive integer.'],
  ])('refuses %s', (_label, body, error) => {
    expect(parseReleaseRequest(body)).toEqual({ error });
  });
});
