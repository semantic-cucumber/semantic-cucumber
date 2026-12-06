import { describe, expect, it } from 'vitest';

import {
  CatalogUnavailableError,
  InventoryUnavailableError,
  parseOrderRequest,
  placeOrder,
  type Order,
  type OrderStatus,
  type ReservationOutcome,
  ProductNotSoldError,
} from '../../src/place-order.ts';

class RecordingOrderStore {
  readonly events: string[] = [];
  readonly orders = new Map<string, Order>();

  async insert(order: Order): Promise<void> {
    this.events.push(`insert ${order.id} ${order.status}`);
    this.orders.set(order.id, order);
  }

  async updateStatus(orderId: string, status: OrderStatus): Promise<void> {
    this.events.push(`update ${orderId} ${status}`);
    this.orders.set(orderId, { ...(this.orders.get(orderId) as Order), status });
  }
}

function inventoryAnswering(outcome: ReservationOutcome, store: RecordingOrderStore) {
  return {
    async reserve(order: Order): Promise<ReservationOutcome> {
      store.events.push(`reserve ${order.id}`);
      return outcome;
    },
  };
}

const request = { customer: 'alice@demo-shop.test', sku: 'mug-blue', quantity: 2, giftWrap: false };

// The catalogue sells the blue mug at 12.90, and nothing else.
const catalog = { priceOf: async (sku: string) => (sku === 'mug-blue' ? 1290 : undefined) };

describe('placing an order', () => {
  it('persists the order before asking inventory to reserve it', async () => {
    const store = new RecordingOrderStore();

    await placeOrder(request, { store, catalog, inventory: inventoryAnswering('RESERVED', store), newOrderId: () => 'o-1' });

    expect(store.events).toEqual(['insert o-1 PLACED', 'reserve o-1', 'update o-1 CONFIRMED']);
  });

  it('confirms the order when inventory reserves the stock', async () => {
    const store = new RecordingOrderStore();

    const order = await placeOrder(request, {
      store,
      catalog,
      inventory: inventoryAnswering('RESERVED', store),
      newOrderId: () => 'o-1',
    });

    expect(order).toEqual({ ...request, id: 'o-1', status: 'CONFIRMED', unitPrice: 1290 });
  });

  it('leaves the order awaiting stock when inventory reports a shortage', async () => {
    const store = new RecordingOrderStore();

    const order = await placeOrder(request, {
      store,
      catalog,
      inventory: inventoryAnswering('SHORTAGE', store),
      newOrderId: () => 'o-2',
    });

    expect(order.status).toBe('AWAITING_STOCK');
    expect(store.orders.get('o-2')?.status).toBe('AWAITING_STOCK');
  });
});

describe('placing an order while inventory is down', () => {
  it('keeps the order recorded as placed and reports inventory as unavailable', async () => {
    const store = new RecordingOrderStore();
    const inventory = {
      async reserve(): Promise<ReservationOutcome> {
        throw new Error('connection refused');
      },
    };

    const placing = placeOrder(request, { store, catalog, inventory, newOrderId: () => 'o-3' });

    await expect(placing).rejects.toBeInstanceOf(InventoryUnavailableError);
    await expect(placing).rejects.toMatchObject({ orderId: 'o-3' });
    expect(store.orders.get('o-3')?.status).toBe('PLACED');
  });
});

describe('placing an order the catalogue cannot price', () => {
  it('refuses a product the catalogue does not sell, writing nothing and reserving nothing', async () => {
    const store = new RecordingOrderStore();

    const placing = placeOrder({ ...request, sku: 'mug-old' }, { store, catalog, inventory: inventoryAnswering('RESERVED', store), newOrderId: () => 'o-4' });

    await expect(placing).rejects.toBeInstanceOf(ProductNotSoldError);
    expect(store.events).toEqual([]);
  });

  it('writes nothing while the catalogue cannot answer', async () => {
    const store = new RecordingOrderStore();
    const down = { priceOf: async (): Promise<number | undefined> => { throw new Error('connection refused'); } };

    const placing = placeOrder(request, { store, catalog: down, inventory: inventoryAnswering('RESERVED', store), newOrderId: () => 'o-5' });

    await expect(placing).rejects.toBeInstanceOf(CatalogUnavailableError);
    expect(store.events).toEqual([]);
  });
});

describe('reading an order request', () => {
  const customer = 'alice@demo-shop.test';

  it('accepts a sku and a positive quantity, for the authenticated customer', () => {
    expect(parseOrderRequest({ sku: 'mug-blue', quantity: 2 }, customer)).toEqual({ request });
  });

  it('ignores a customer written in the body: the token decides who orders', () => {
    const body = { customer: 'mallory@demo-shop.test', sku: 'mug-blue', quantity: 2 };

    expect(parseOrderRequest(body, customer)).toEqual({ request });
  });

  it('takes a gift wrapping when the customer asks for one', () => {
    expect(parseOrderRequest({ sku: 'mug-blue', quantity: 2, giftWrap: true }, customer)).toEqual({ request: { ...request, giftWrap: true } });
  });

  it.each([
    ['a missing body', undefined],
    ['an empty sku', { sku: '', quantity: 1 }],
    ['a zero quantity', { sku: 'mug-blue', quantity: 0 }],
    ['a fractional quantity', { sku: 'mug-blue', quantity: 1.5 }],
    ['a gift wrapping that is not a yes or a no', { sku: 'mug-blue', quantity: 1, giftWrap: 'yes' }],
  ])('rejects %s', (_label, body) => {
    expect(parseOrderRequest(body, customer)).toHaveProperty('error');
  });
});
