import { describe, expect, it } from 'vitest';
import { createDemoBackend, type DemoBackend } from '../../common/src/demo/backend';
import { ARRIVE_AFTER_MS, DATABASE_KEY, SHIP_AFTER_MS, type KeyValueStore } from '../../common/src/demo/database';
import { matchPath } from '../../common/src/demo/http';
import { signedInFrom } from '../../common/src/session';

class MemoryStore implements KeyValueStore {
  private readonly values = new Map<string, string>();
  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
  removeItem(key: string): void {
    this.values.delete(key);
  }
}

const START = Date.UTC(2026, 9, 10, 9, 0, 0);

function demo() {
  const store = new MemoryStore();
  let now = START;
  const backend = createDemoBackend(store, () => now);
  const call = (method: string, path: string, body?: unknown, token?: string) =>
    backend.answer({
      method,
      url: new URL(path, 'http://shop.test'),
      body: body === undefined ? null : JSON.stringify(body),
      authorization: token === undefined ? null : `Bearer ${token}`,
    });
  const signIn = (email: string): string => (call('POST', '/api/customers/sessions', { email, password: 'demo' }).body as { token: string }).token;
  return { store, backend, call, signIn, later: (milliseconds: number) => (now += milliseconds) };
}

describe('the paths of the demo services', () => {
  it('give their parameters to a matching pattern', () => {
    expect(matchPath('/products/:sku/reviews', '/products/desk-lamp/reviews')).toEqual({ sku: 'desk-lamp' });
  });

  it('do not match a pattern of another length or another word', () => {
    expect(matchPath('/products/:sku', '/products/desk-lamp/reviews')).toBeNull();
    expect(matchPath('/orders/:id', '/products/desk-lamp')).toBeNull();
  });
});

describe('signing in to the demo', () => {
  it('gives a token the storefront reads as the account', () => {
    const { signIn } = demo();
    expect(signedInFrom(signIn('alice@demo-shop.test'), START / 1000)).toEqual({ email: 'alice@demo-shop.test', kind: 'customer' });
  });

  it('refuses a wrong password', () => {
    const { call } = demo();
    expect(call('POST', '/api/customers/sessions', { email: 'alice@demo-shop.test', password: 'nope' }).status).toBe(401);
  });
});

describe('the catalog of the demo', () => {
  it('lists what is on sale in a category, with photos, and nothing in draft', () => {
    const { call } = demo();
    const lamps = call('GET', '/api/catalog/categories/lamps/products').body as { sku: string; image?: string }[];
    expect(lamps.map((product) => product.sku)).toContain('desk-lamp');
    expect(lamps.map((product) => product.sku)).not.toContain('brass-lamp');
    expect(lamps.every((product) => product.image?.startsWith('/assets/products/'))).toBe(true);
  });

  it('fills every aisle', () => {
    const { call } = demo();
    for (const category of ['lamps', 'chairs', 'notebooks']) {
      expect((call('GET', `/api/catalog/categories/${category}/products`).body as unknown[]).length).toBeGreaterThanOrEqual(4);
    }
  });

  it('lets only a merchandiser manage it', () => {
    const { call, signIn } = demo();
    const product = { sku: 'new-lamp', name: 'New lamp', category: 'lamps', price: 5000 };
    expect(call('POST', '/api/catalog/products', product).status).toBe(401);
    expect(call('POST', '/api/catalog/products', product, signIn('alice@demo-shop.test')).status).toBe(403);
    expect(call('POST', '/api/catalog/products', product, signIn('merch@demo-shop.test'))).toEqual({ status: 201, body: { ...product, status: 'DRAFT' } });
  });

  it('publishes a draft, which then appears on the shelf', () => {
    const { call, signIn } = demo();
    expect(call('POST', '/api/catalog/products/brass-lamp/publish', undefined, signIn('merch@demo-shop.test')).status).toBe(200);
    expect(call('GET', '/api/catalog/products/brass-lamp').status).toBe(200);
  });
});

describe('the reviews of the demo', () => {
  it('count the earlier ratings with the written reviews', () => {
    const { call } = demo();
    const { ratings, reviews } = call('GET', '/api/catalog/products/desk-lamp/reviews').body as { ratings: Record<string, number>; reviews: unknown[] };
    expect(reviews).toHaveLength(3);
    expect(Object.values(ratings).reduce((total, count) => total + count, 0)).toBe(126);
  });

  it('take a signed-in customer’s review, named by their first name, and show it first', () => {
    const { call, signIn } = demo();
    const posted = call('POST', '/api/catalog/products/desk-lamp/reviews', { rating: 4, comment: ' Solid. ' }, signIn('alice@demo-shop.test'));
    expect(posted).toEqual({ status: 201, body: { author: 'Alice', rating: 4, comment: 'Solid.', postedAt: '2026-10-10' } });
    const { reviews } = call('GET', '/api/catalog/products/desk-lamp/reviews').body as { reviews: { author: string }[] };
    expect(reviews[0]?.author).toBe('Alice');
  });

  it('refuse a visitor and a rating out of range', () => {
    const { call, signIn } = demo();
    expect(call('POST', '/api/catalog/products/desk-lamp/reviews', { rating: 4, comment: '' }).status).toBe(401);
    expect(call('POST', '/api/catalog/products/desk-lamp/reviews', { rating: 6, comment: '' }, signIn('alice@demo-shop.test')).status).toBe(400);
  });
});

describe('the stock of the demo', () => {
  it('tells what is left of the products asked, with the day a sold-out one is back', () => {
    const { call } = demo();
    const levels = call('GET', '/api/inventory/stock?skus=desk-lamp,light-column,unknown').body as { sku: string; available: number; expectedBack?: string }[];
    expect(levels).toHaveLength(2);
    expect(levels.find((level) => level.sku === 'desk-lamp')?.available).toBe(12);
    expect(levels.find((level) => level.sku === 'light-column')).toEqual({ sku: 'light-column', available: 0, expectedBack: '2026-10-31' });
  });

  it('takes a back-in-stock alert and cancels it', () => {
    const { call } = demo();
    const created = call('POST', '/api/notifications/stock-alerts', { sku: 'light-column', email: 'sam@example.com', categoryDeals: false });
    expect(created.status).toBe(201);
    const { id } = created.body as { id: string };
    expect(call('DELETE', `/api/notifications/stock-alerts/${id}`).status).toBe(204);
    expect(call('DELETE', `/api/notifications/stock-alerts/${id}`).status).toBe(404);
  });
});

describe('an order placed in the demo', () => {
  it('takes from the stock, then leaves and arrives on the demo’s clock', () => {
    const { call, signIn, backend, later } = demo();
    const alice = signIn('alice@demo-shop.test');
    const placed = call('POST', '/api/orders/orders', { sku: 'floor-lamp', quantity: 2 }, alice).body as { id: string; status: string };
    expect(placed.status).toBe('CONFIRMED');
    expect((call('GET', '/api/inventory/stock?skus=floor-lamp').body as { available: number }[])[0]?.available).toBe(1);
    expect(call('GET', `/api/shipping/orders/${placed.id}/shipment`, undefined, alice).body).toMatchObject({ status: 'TO_PREPARE', trackingNumber: null });

    later(SHIP_AFTER_MS);
    const shipped = backend.tick();
    expect(shipped).toEqual([{ kind: 'shipped', orderId: placed.id, trackingNumber: expect.stringMatching(/^DS\d{8}$/) }]);

    later(ARRIVE_AFTER_MS);
    expect(backend.tick()).toEqual([{ kind: 'delivered', orderId: placed.id }]);
    expect(call('GET', `/api/shipping/orders/${placed.id}/shipment`, undefined, alice).body).toMatchObject({ status: 'DELIVERED' });
  });

  it('waits for stock when there is not enough, and has no parcel yet', () => {
    const { call, signIn } = demo();
    const alice = signIn('alice@demo-shop.test');
    const placed = call('POST', '/api/orders/orders', { sku: 'floor-lamp', quantity: 9 }, alice).body as { id: string; status: string };
    expect(placed.status).toBe('AWAITING_STOCK');
    expect(call('GET', `/api/shipping/orders/${placed.id}/shipment`, undefined, alice).status).toBe(404);
  });

  it('is refused when the product is not on sale', () => {
    const { call, signIn } = demo();
    expect(call('POST', '/api/orders/orders', { sku: 'brass-lamp', quantity: 1 }, signIn('alice@demo-shop.test')).status).toBe(422);
  });

  it('can be cancelled until its parcel leaves, and gives its stock back', () => {
    const { call, signIn, backend, later } = demo();
    const alice = signIn('alice@demo-shop.test');
    const first = call('POST', '/api/orders/orders', { sku: 'arc-lamp', quantity: 1 }, alice).body as { id: string };
    expect(call('POST', `/api/orders/orders/${first.id}/cancel`, undefined, alice).body).toEqual({ id: first.id, status: 'CANCELLED' });
    expect((call('GET', '/api/inventory/stock?skus=arc-lamp').body as { available: number }[])[0]?.available).toBe(5);

    const second = call('POST', '/api/orders/orders', { sku: 'arc-lamp', quantity: 1 }, alice).body as { id: string };
    later(SHIP_AFTER_MS);
    backend.tick();
    expect(call('POST', `/api/orders/orders/${second.id}/cancel`, undefined, alice).status).toBe(409);
  });

  it('is listed in the history, latest first, until it is hidden; never shown to someone else', () => {
    const { call, signIn, later } = demo();
    const alice = signIn('alice@demo-shop.test');
    later(1000);
    const placed = call('POST', '/api/orders/orders', { sku: 'desk-lamp', quantity: 1 }, alice).body as { id: string };
    expect((call('GET', '/api/orders/orders', undefined, alice).body as { id: string }[])[0]?.id).toBe(placed.id);
    expect(call('GET', `/api/orders/orders/${placed.id}`, undefined, signIn('merch@demo-shop.test')).status).toBe(404);
    call('POST', `/api/orders/orders/${placed.id}/hide`, undefined, alice);
    expect((call('GET', '/api/orders/orders', undefined, alice).body as { id: string }[]).map((order) => order.id)).not.toContain(placed.id);
  });
});

describe('the demo kept in the browser', () => {
  it('remembers what changed, and starts afresh once reset', () => {
    const { call, signIn, store, backend } = demo();
    call('POST', '/api/catalog/products/desk-lamp/reviews', { rating: 5, comment: '' }, signIn('alice@demo-shop.test'));
    const again = createDemoBackend(store, () => START);
    const read = () => (again.answer({ method: 'GET', url: new URL('http://shop.test/api/catalog/products/desk-lamp/reviews'), body: null, authorization: null }).body as { reviews: unknown[] }).reviews;
    expect(read()).toHaveLength(4);
    backend.reset();
    expect(store.getItem(DATABASE_KEY)).toBeNull();
    expect(read()).toHaveLength(3);
  });

  it('answers an unknown service or route with a 404', () => {
    const { call } = demo();
    expect(call('GET', '/api/payments/charges').status).toBe(404);
    expect(call('GET', '/api/catalog/nothing-here').status).toBe(404);
  });
});
