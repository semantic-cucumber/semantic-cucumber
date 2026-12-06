import { describe, expect, it } from 'vitest';
import { orderedItem } from '../../common/src/order-item';
import type { Order } from '../../common/src/orders-api';

const order: Order = { id: 'o-1002', sku: 'notes-notebook', quantity: 3, unitPrice: 1200, status: 'CONFIRMED' };
const notebook = { sku: 'notes-notebook', name: 'Notes notebook', category: 'notebooks', price: 1300, image: '/assets/products/notes-notebook.webp' };

describe('what an order page shows of what was bought', () => {
  it('names the product, shows its photo and leads to its page', () => {
    expect(orderedItem(order, notebook)).toEqual({
      name: 'Notes notebook',
      page: '/products/notes-notebook',
      category: 'notebooks',
      photo: '/assets/products/notes-notebook.webp',
      amount: '3 × €12.00 — €36.00',
    });
  });

  it('keeps the price paid, not the price of today', () => {
    expect(orderedItem(order, notebook).amount).toBe('3 × €12.00 — €36.00');
  });

  it('falls back on the SKU, without photo nor page, when catalog no longer sells the product', () => {
    expect(orderedItem(order, null)).toEqual({ name: 'notes-notebook', page: null, category: null, photo: null, amount: '3 × €12.00 — €36.00' });
  });
});
