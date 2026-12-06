import { describe, expect, it } from 'vitest';

import { signToken } from '../../../shared/src/tokens.ts';
import type { Order } from '../../src/place-order.ts';
import { routeRequest } from '../../src/routes.ts';

const authSecret = 'secret';
const placedOrder: Order = { id: 'o-7', customer: 'alice@demo-shop.test', sku: 'mug-blue', quantity: 1, status: 'CONFIRMED', unitPrice: 1290, giftWrap: false };
const dependencies = {
  store: {
    insert: async () => {},
    updateStatus: async () => {},
    find: async (orderId: string) => (orderId === placedOrder.id ? placedOrder : undefined),
    findByIdempotencyKey: async (): Promise<Order | undefined> => undefined,
    hide: async () => {},
    shownOrdersOf: async (customer: string) => (customer === placedOrder.customer ? [placedOrder] : []),
  },
  catalog: { priceOf: async (sku: string) => (sku === 'mug-blue' ? 1290 : undefined) },
  inventory: { reserve: async (_order: Order) => 'RESERVED' as const, release: async (_order: Order) => {} },
  payments: { refund: async (_orderId: string) => {} },
  events: { publish: async () => {} },
  newOrderId: () => 'o-1',
  authSecret,
};

const signedIn = `Bearer ${signToken({ kind: 'customer', sub: 'alice@demo-shop.test' }, authSecret)}`;
const otherCustomer = `Bearer ${signToken({ kind: 'customer', sub: 'bob@demo-shop.test' }, authSecret)}`;
const support = `Bearer ${signToken({ kind: 'support', sub: 'sam@demo-shop.test' }, authSecret)}`;
const order = { sku: 'mug-blue', quantity: 1 };

describe('the order history', () => {
  it("gives the signed-in customer's own orders", async () => {
    expect(await routeRequest({ method: 'GET', path: '/orders', authorization: signedIn, body: undefined }, dependencies)).toEqual({
      status: 200,
      body: [placedOrder],
    });
    expect((await routeRequest({ method: 'GET', path: '/orders', authorization: otherCustomer, body: undefined }, dependencies)).body).toEqual([]);
  });

  it('refuses a visitor with 401, and support, who has no history, with 403', async () => {
    expect((await routeRequest({ method: 'GET', path: '/orders', body: undefined }, dependencies)).status).toBe(401);
    expect((await routeRequest({ method: 'GET', path: '/orders', authorization: support, body: undefined }, dependencies)).status).toBe(403);
  });
});

describe('the orders HTTP routes', () => {
  it('answers the health probe', async () => {
    expect(await routeRequest({ method: 'GET', path: '/health', body: undefined }, dependencies)).toEqual({
      status: 200,
      body: { status: 'UP' },
    });
  });

  it('creates an order for the signed-in customer and returns its id and status', async () => {
    const response = await routeRequest(
      { method: 'POST', path: '/orders', authorization: signedIn, body: order },
      dependencies,
    );

    expect(response).toEqual({ status: 201, headers: { Location: '/orders/o-1' }, body: { id: 'o-1', status: 'CONFIRMED' } });
  });

  // A client that lost the answer sends the same order again: it must get the first one back, not a second order.
  it('answers an order sent again under the same idempotency key with the order already placed, placing nothing', async () => {
    const inserted: Order[] = [];
    const replayed = {
      ...dependencies,
      store: {
        ...dependencies.store,
        insert: async (placed: Order) => void inserted.push(placed),
        findByIdempotencyKey: async (customer: string, key: string) =>
          customer === placedOrder.customer && key === 'k-1' ? placedOrder : undefined,
      },
    };

    const response = await routeRequest(
      { method: 'POST', path: '/orders', authorization: signedIn, idempotencyKey: 'k-1', body: order },
      replayed,
    );

    expect(response).toEqual({ status: 200, headers: { Location: '/orders/o-7' }, body: { id: 'o-7', status: 'CONFIRMED' } });
    expect(inserted).toEqual([]);
  });

  it('records the idempotency key with the order it places', async () => {
    const inserted: Order[] = [];
    const recording = { ...dependencies, store: { ...dependencies.store, insert: async (placed: Order) => void inserted.push(placed) } };

    await routeRequest({ method: 'POST', path: '/orders', authorization: signedIn, idempotencyKey: 'k-2', body: order }, recording);

    expect(inserted[0]?.idempotencyKey).toBe('k-2');
  });

  it('answers 422 to an order of a product the catalogue does not sell', async () => {
    const response = await routeRequest(
      { method: 'POST', path: '/orders', authorization: signedIn, body: { sku: 'mug-old', quantity: 1 } },
      dependencies,
    );

    expect(response.status).toBe(422);
  });

  it('answers 503 without an order id while the catalogue cannot answer', async () => {
    const catalogDown = { ...dependencies, catalog: { priceOf: async (): Promise<number | undefined> => { throw new Error('down'); } } };

    const response = await routeRequest({ method: 'POST', path: '/orders', authorization: signedIn, body: order }, catalogDown);

    expect(response.status).toBe(503);
    expect(response.body).not.toHaveProperty('id');
  });

  it('creates the same order through the legacy route kept for older clients', async () => {
    const response = await routeRequest(
      { method: 'POST', path: '/api/orders', authorization: signedIn, body: order },
      dependencies,
    );

    expect(response).toEqual({ status: 201, headers: { Location: '/orders/o-1' }, body: { id: 'o-1', status: 'CONFIRMED' } });
  });

  it.each([
    ['no token', undefined],
    ['a forged token', `Bearer ${signToken({ kind: 'customer', sub: 'alice@demo-shop.test' }, 'other')}`],
  ])('refuses an order with 401 when it carries %s', async (_label, authorization) => {
    const response = await routeRequest({ method: 'POST', path: '/orders', authorization, body: order }, dependencies);

    expect(response.status).toBe(401);
  });

  it.each([
    ['support', support],
    ['a service', `Bearer ${signToken({ kind: 'service', sub: 'orders', rights: [] }, authSecret)}`],
  ])('refuses an order with 403 when %s places it', async (_label, authorization) => {
    const response = await routeRequest({ method: 'POST', path: '/orders', authorization, body: order }, dependencies);

    expect(response.status).toBe(403);
  });

  it.each([
    ['the customer cancels their own order', signedIn, 'cancel', 200],
    ['support cancels any order', support, 'cancel', 200],
    ['a customer cancels the order of another', otherCustomer, 'cancel', 403],
    ['nobody signed in cancels', undefined, 'cancel', 401],
    ['the customer refunds their order', signedIn, 'refund', 403],
    ['support refunds an order not cancelled', support, 'refund', 409],
  ])('answers as expected when %s', async (_label, authorization, transition, status) => {
    const response = await routeRequest(
      { method: 'POST', path: `/orders/o-7/${transition}`, authorization, body: undefined },
      dependencies,
    );

    expect(response.status).toBe(status);
  });

  it('answers a cancellation with the order and its new status', async () => {
    const response = await routeRequest(
      { method: 'POST', path: '/orders/o-7/cancel', authorization: signedIn, body: undefined },
      dependencies,
    );

    expect(response.body).toEqual({ id: 'o-7', status: 'CANCELLED' });
  });

  it('announces a cancellation once the order is cancelled, and nothing for a refused one', async () => {
    const published: unknown[] = [];
    const recording = { ...dependencies, events: { publish: async (event: unknown) => void published.push(event) } };

    await routeRequest({ method: 'POST', path: '/orders/o-7/cancel', authorization: signedIn, body: undefined }, recording);
    await routeRequest({ method: 'POST', path: '/orders/o-7/cancel', authorization: otherCustomer, body: undefined }, recording);

    expect(published).toEqual([{ type: 'OrderCancelled', payload: { orderId: 'o-7', customer: 'alice@demo-shop.test' } }]);
  });

  describe('a refund', () => {
    const cancelledOrder: Order = { ...placedOrder, id: 'o-8', status: 'CANCELLED' };

    function refunding(refund: (orderId: string) => Promise<void>) {
      const updated: string[] = [];
      const refunded: string[] = [];
      const withCancelledOrder = {
        ...dependencies,
        store: { ...dependencies.store, find: async () => cancelledOrder, updateStatus: async (id: string) => void updated.push(id) },
        payments: { refund: async (orderId: string) => (refunded.push(orderId), refund(orderId)) },
      };
      const request = { method: 'POST', path: '/orders/o-8/refund', authorization: support, body: undefined };
      return { response: () => routeRequest(request, withCancelledOrder), updated, refunded };
    }

    it('pays the order back at the payment provider, then marks it refunded', async () => {
      const { response, updated, refunded } = refunding(async () => {});

      expect((await response()).body).toEqual({ id: 'o-8', status: 'REFUNDED' });
      expect(refunded).toEqual(['o-8']);
      expect(updated).toEqual(['o-8']);
    });

    it('answers 502 and leaves the order as it was when the provider refuses the refund', async () => {
      const { response, updated } = refunding(async () => {
        throw new Error('the payment provider refused the refund: HTTP 503');
      });

      expect(await response()).toEqual({
        status: 502,
        body: { id: 'o-8', status: 'CANCELLED', error: 'the payment provider refused the refund: HTTP 503' },
      });
      expect(updated).toEqual([]);
    });

    it('asks nothing of the provider for a cancellation', async () => {
      const refunded: string[] = [];
      const spied = { ...dependencies, payments: { refund: async (orderId: string) => void refunded.push(orderId) } };
      const response = await routeRequest({ method: 'POST', path: '/orders/o-7/cancel', authorization: support, body: undefined }, spied);

      expect(response.status).toBe(200);
      expect(refunded).toEqual([]);
    });
  });

  describe('a cancellation', () => {
    function cancelling(order: Order, release: (order: Order) => Promise<void> = async () => {}) {
      const updated: string[] = [];
      const released: string[] = [];
      const spied = {
        ...dependencies,
        store: { ...dependencies.store, find: async () => order, updateStatus: async (id: string) => void updated.push(id) },
        inventory: { ...dependencies.inventory, release: async (toRelease: Order) => (released.push(toRelease.id), release(toRelease)) },
      };
      const request = { method: 'POST', path: `/orders/${order.id}/cancel`, authorization: support, body: undefined };
      return { response: () => routeRequest(request, spied), updated, released };
    }

    it('gives the stock of a confirmed order back to inventory, then marks it cancelled', async () => {
      const { response, updated, released } = cancelling(placedOrder);

      expect((await response()).status).toBe(200);
      expect(released).toEqual(['o-7']);
      expect(updated).toEqual(['o-7']);
    });

    it.each<Order['status']>(['PLACED', 'AWAITING_STOCK'])('releases nothing for an order %s, which holds no stock', async (status) => {
      const { response, released } = cancelling({ ...placedOrder, status });

      expect((await response()).status).toBe(200);
      expect(released).toEqual([]);
    });

    it('answers 502 and leaves the order confirmed when inventory refuses the release', async () => {
      const { response, updated } = cancelling(placedOrder, async () => {
        throw new Error('inventory refused to release the stock: HTTP 503');
      });

      expect(await response()).toEqual({
        status: 502,
        body: { id: 'o-7', status: 'CONFIRMED', error: 'inventory refused to release the stock: HTTP 503' },
      });
      expect(updated).toEqual([]);
    });
  });

  describe('hiding an order from the history', () => {
    function hiding(authorization: string | undefined, orderId: string) {
      const hidden: string[] = [];
      const spied = { ...dependencies, store: { ...dependencies.store, hide: async (id: string) => void hidden.push(id) } };
      const request = { method: 'POST', path: `/orders/${orderId}/hide`, authorization, body: undefined };
      return { response: () => routeRequest(request, spied), hidden };
    }

    it('hides the order of the customer who asks', async () => {
      const { response, hidden } = hiding(signedIn, 'o-7');

      expect((await response()).status).toBe(204);
      expect(hidden).toEqual(['o-7']);
    });

    it.each([
      ['the order of another customer', otherCustomer, 'o-7'],
      ['an unknown order', signedIn, 'o-404'],
    ])('answers the same 204 and hides nothing for %s', async (_label, authorization, orderId) => {
      const { response, hidden } = hiding(authorization, orderId);

      expect((await response()).status).toBe(204);
      expect(hidden).toEqual([]);
    });

    it.each([
      ['support', support, 403],
      ['nobody signed in', undefined, 401],
    ])('refuses %s', async (_label, authorization, status) => {
      const { response, hidden } = hiding(authorization, 'o-7');

      expect((await response()).status).toBe(status);
      expect(hidden).toEqual([]);
    });
  });

  it('answers 404 to a transition on an unknown order', async () => {
    const response = await routeRequest(
      { method: 'POST', path: '/orders/o-404/cancel', authorization: support, body: undefined },
      dependencies,
    );

    expect(response.status).toBe(404);
  });

  it('refuses an invalid order with 400', async () => {
    const response = await routeRequest(
      { method: 'POST', path: '/orders', authorization: signedIn, body: { sku: 'x' } },
      dependencies,
    );

    expect(response.status).toBe(400);
  });

  it('answers 503 with the placed order when inventory is unavailable', async () => {
    const failingInventory = {
      ...dependencies,
      inventory: {
        ...dependencies.inventory,
        reserve: async (_order: Order): Promise<'RESERVED'> => {
          throw new Error('connection refused');
        },
      },
    };

    const response = await routeRequest(
      { method: 'POST', path: '/orders', authorization: signedIn, body: order },
      failingInventory,
    );

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ id: 'o-1', status: 'PLACED' });
  });

  it('shows an order to its customer and to support', async () => {
    const read = (authorization: string) => routeRequest({ method: 'GET', path: '/orders/o-7', authorization, body: undefined }, dependencies);

    expect(await read(signedIn)).toEqual({ status: 200, body: placedOrder });
    expect(await read(support)).toEqual({ status: 200, body: placedOrder });
  });

  it("answers someone else's order as an unknown one", async () => {
    const response = await routeRequest({ method: 'GET', path: '/orders/o-7', authorization: otherCustomer, body: undefined }, dependencies);

    expect(response).toEqual({ status: 404, body: { error: 'No order o-7.' } });
  });

  it('asks to sign in before showing an order', async () => {
    const response = await routeRequest({ method: 'GET', path: '/orders/o-7', body: undefined }, dependencies);

    expect(response.status).toBe(401);
  });

  it('answers 404 to an unknown route', async () => {
    const response = await routeRequest({ method: 'DELETE', path: '/orders', body: undefined }, dependencies);

    expect(response.status).toBe(404);
  });
});
