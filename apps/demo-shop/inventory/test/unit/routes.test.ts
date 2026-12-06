import { describe, expect, it } from 'vitest';

import { signToken, type Claims } from '../../../shared/src/tokens.ts';
import { routeRequest } from '../../src/routes.ts';
import { InMemoryStock, RecordingPublisher } from './in-memory-stock.ts';

const authSecret = 'secret';
const dependencies = {
  stock: new InMemoryStock([{ sku: 'mug-blue', available: 10 }]),
  events: { publish: async () => {} },
  authSecret,
};

const bearer = (claims: Claims, secret = authSecret) => `Bearer ${signToken(claims, secret)}`;
const allowed = bearer({ kind: 'service', sub: 'orders', rights: ['reserve'] });
const reservation = { orderId: 'o-1', customer: 'alice@demo-shop.test', sku: 'mug-blue', quantity: 1 };

describe('the inventory HTTP routes', () => {
  it('answers the health probe', async () => {
    const response = await routeRequest({ method: 'GET', path: '/health', body: undefined }, dependencies);

    expect(response.status).toBe(200);
  });

  it('returns the reservation outcome to a service allowed to reserve', async () => {
    const response = await routeRequest(
      { method: 'POST', path: '/reservations', authorization: allowed, body: reservation },
      dependencies,
    );

    expect(response).toEqual({ status: 200, body: { outcome: 'RESERVED' } });
  });

  it.each([
    ['no token', undefined],
    ['a forged token', bearer({ kind: 'service', sub: 'orders', rights: ['reserve'] }, 'other')],
    ['a customer token', bearer({ kind: 'customer', sub: 'alice@demo-shop.test' })],
  ])('refuses with 401 a request carrying %s', async (_label, authorization) => {
    const response = await routeRequest(
      { method: 'POST', path: '/reservations', authorization, body: reservation },
      dependencies,
    );

    expect(response.status).toBe(401);
  });

  it('refuses with 403 a service that was not granted the right to reserve', async () => {
    const authorization = bearer({ kind: 'service', sub: 'reporting', rights: [] });

    const response = await routeRequest(
      { method: 'POST', path: '/reservations', authorization, body: reservation },
      dependencies,
    );

    expect(response.status).toBe(403);
  });

  it('refuses an invalid reservation with 400', async () => {
    const response = await routeRequest(
      { method: 'POST', path: '/reservations', authorization: allowed, body: {} },
      dependencies,
    );

    expect(response.status).toBe(400);
  });

  describe('a release', () => {
    const release = { orderId: 'o-1', sku: 'mug-blue', quantity: 2 };

    function releasing(authorization: string | undefined, body: unknown) {
      const putBack: [string, number][] = [];
      const stock = new InMemoryStock([{ sku: 'mug-blue', available: 10 }]);
      stock.putBack = async (sku: string, quantity: number) => void putBack.push([sku, quantity]);
      const spied = { ...dependencies, stock };
      return { response: () => routeRequest({ method: 'POST', path: '/releases', authorization, body }, spied), putBack };
    }

    it('puts the units of the order back in stock for a service allowed to reserve', async () => {
      const { response, putBack } = releasing(allowed, release);

      expect(await response()).toEqual({ status: 204, body: undefined });
      expect(putBack).toEqual([['mug-blue', 2]]);
    });

    it.each([
      ['no token', undefined, 401],
      ['a service not allowed to reserve', bearer({ kind: 'service', sub: 'reporting', rights: [] }), 403],
    ])('refuses a release carrying %s, and puts nothing back', async (_label, authorization, status) => {
      const { response, putBack } = releasing(authorization, release);

      expect((await response()).status).toBe(status);
      expect(putBack).toEqual([]);
    });

    it('refuses an invalid release with 400', async () => {
      const { response, putBack } = releasing(allowed, { orderId: 'o-1', sku: 'mug-blue', quantity: 0 });

      expect((await response()).status).toBe(400);
      expect(putBack).toEqual([]);
    });
  });

  it('answers 404 to an unknown route', async () => {
    const response = await routeRequest({ method: 'GET', path: '/stocks', body: undefined }, dependencies);

    expect(response.status).toBe(404);
  });
});

describe('the stock of the products', () => {
  const stock = () => new InMemoryStock([{ sku: 'mug-blue', available: 3 }, { sku: 'mug-red', available: 0, expectedBack: '2026-11-02' }]);

  it('is read by anyone, for the products inventory knows among those asked', async () => {
    const response = await routeRequest({ method: 'GET', path: '/stock', query: { skus: 'mug-red,mug-blue,mug-none' }, body: undefined }, { ...dependencies, stock: stock() });

    expect(response).toEqual({ status: 200, body: [{ sku: 'mug-blue', available: 3 }, { sku: 'mug-red', available: 0, expectedBack: '2026-11-02' }] });
  });

  it('answers 400 when the products are not named', async () => {
    expect((await routeRequest({ method: 'GET', path: '/stock', body: undefined }, dependencies)).status).toBe(400);
  });
});

describe('restocking a product', () => {
  const warehouse = bearer({ kind: 'warehouse', sub: 'will@warehouse.demo-shop.test' });

  it('takes the units the warehouse received, and says the stock it now has', async () => {
    const events = new RecordingPublisher();
    const response = await routeRequest(
      { method: 'POST', path: '/restocks', authorization: warehouse, body: { sku: 'mug-red', quantity: 4 } },
      { ...dependencies, stock: new InMemoryStock([{ sku: 'mug-red', available: 0 }]), events },
    );

    expect(response).toEqual({ status: 200, body: { sku: 'mug-red', available: 4 } });
    expect(events.published).toHaveLength(1);
  });

  it('refuses a caller without a token with 401, and anyone but the warehouse with 403', async () => {
    const body = { sku: 'mug-blue', quantity: 1 };
    expect((await routeRequest({ method: 'POST', path: '/restocks', body }, dependencies)).status).toBe(401);
    expect((await routeRequest({ method: 'POST', path: '/restocks', authorization: allowed, body }, dependencies)).status).toBe(403);
  });

  it('answers 400 to a malformed restock, and 404 for a product inventory does not hold', async () => {
    expect((await routeRequest({ method: 'POST', path: '/restocks', authorization: warehouse, body: { sku: 'mug-blue' } }, dependencies)).status).toBe(400);
    expect((await routeRequest({ method: 'POST', path: '/restocks', authorization: warehouse, body: { sku: 'mug-none', quantity: 1 } }, dependencies)).status).toBe(404);
  });
});
