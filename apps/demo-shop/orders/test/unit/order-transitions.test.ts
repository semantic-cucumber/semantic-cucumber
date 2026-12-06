import { describe, expect, it } from 'vitest';

import { holdsReservedStock, statusAfterCancellation, statusAfterRefund } from '../../src/order-transitions.ts';
import type { Order, OrderStatus } from '../../src/place-order.ts';

function orderIn(status: OrderStatus): Order {
  return { id: 'o-1', customer: 'alice@demo-shop.test', sku: 'mug-blue', quantity: 1, status, unitPrice: 1290, giftWrap: false };
}

describe('the transitions of an order', () => {
  it.each<OrderStatus>(['PLACED', 'CONFIRMED', 'AWAITING_STOCK'])('cancels an order still %s', (status) => {
    expect(statusAfterCancellation(orderIn(status))).toBe('CANCELLED');
  });

  it.each<OrderStatus>(['CANCELLED', 'REFUNDED'])('cannot cancel an order already %s', (status) => {
    expect(statusAfterCancellation(orderIn(status))).toBeUndefined();
  });

  it('refunds a cancelled order', () => {
    expect(statusAfterRefund(orderIn('CANCELLED'))).toBe('REFUNDED');
  });

  it.each<OrderStatus>(['PLACED', 'CONFIRMED', 'AWAITING_STOCK', 'REFUNDED'])('does not refund an order %s', (status) => {
    expect(statusAfterRefund(orderIn(status))).toBeUndefined();
  });

  it('knows only a confirmed order holds reserved stock', () => {
    expect((['PLACED', 'CONFIRMED', 'AWAITING_STOCK', 'CANCELLED', 'REFUNDED'] as const).filter((status) => holdsReservedStock(orderIn(status)))).toEqual(['CONFIRMED']);
  });
});
