import { describe, expect, it } from 'vitest';

import { signToken, verifyToken } from '../../../shared/src/tokens.ts';
import type { Customer } from '../../src/customer.ts';
import { hashPassword } from '../../src/passwords.ts';
import { READ_ADDRESSES_RIGHT, routeRequest } from '../../src/routes.ts';
import { InMemoryCustomerStore, RecordingPublisher } from './in-memory-customer-store.ts';

const authSecret = 'secret';
const alice: Customer = {
  id: 'c-alice',
  email: 'alice@demo-shop.test',
  name: 'Alice',
  passwordHash: hashPassword('correct horse'),
  status: 'ACTIVE',
  failedLogins: 0,
  lockedUntil: null,
};
const bob: Customer = { ...alice, id: 'c-bob', email: 'bob@demo-shop.test', name: 'Bob' };

const asAlice = `Bearer ${signToken({ kind: 'customer', sub: alice.email }, authSecret)}`;
const asBob = `Bearer ${signToken({ kind: 'customer', sub: bob.email }, authSecret)}`;
const asSupport = `Bearer ${signToken({ kind: 'support', sub: 'sam@support.demo-shop.test' }, authSecret)}`;
const asShipping = `Bearer ${signToken({ kind: 'service', sub: 'shipping', rights: [READ_ADDRESSES_RIGHT] }, authSecret)}`;
const asServiceWithoutRight = `Bearer ${signToken({ kind: 'service', sub: 'orders', rights: [] }, authSecret)}`;
const home = { line: '1 rue de la Paix', postalCode: '75002', city: 'Paris' };

async function shop() {
  const store = new InMemoryCustomerStore();
  await store.insert(alice);
  await store.insert(bob);
  const ids = ['id-1', 'id-2', 'id-3'];
  const dependencies = {
    accounts: store,
    addresses: store,
    events: new RecordingPublisher(),
    newCustomerId: () => ids.shift()!,
    newAddressId: () => ids.shift()!,
    now: () => 1_000,
    authSecret,
  };
  const call = (method: string, path: string, authorization?: string, body?: unknown) =>
    routeRequest({ method, path, authorization, body }, dependencies);
  return { store, dependencies, call };
}

describe('the customers HTTP routes', () => {
  it('answers the health probe', async () => {
    const { call } = await shop();
    expect(await call('GET', '/health')).toEqual({ status: 200, body: { status: 'UP' } });
  });

  it('creates an account for anyone, signed in or not', async () => {
    const { call } = await shop();

    expect(await call('POST', '/customers', undefined, { email: 'carol@demo-shop.test', name: 'Carol', password: 'correct horse' })).toEqual({
      status: 201,
      body: { id: 'id-1' },
    });
  });

  it('answers 409 for an e-mail already used and 400 for an invalid account', async () => {
    const { call } = await shop();

    expect((await call('POST', '/customers', undefined, { email: alice.email, name: 'A', password: 'correct horse' })).status).toBe(409);
    expect((await call('POST', '/customers', undefined, { email: 'carol', name: 'C', password: 'correct horse' })).status).toBe(400);
  });

  it('opens a session with a customer token naming the account by e-mail', async () => {
    const { call } = await shop();

    const response = await call('POST', '/sessions', undefined, { email: alice.email, password: 'correct horse' });

    expect(response.status).toBe(200);
    expect(verifyToken((response.body as { token: string }).token, authSecret)).toEqual({ kind: 'customer', sub: alice.email });
  });

  it('answers 401 to a wrong password and 429 to a locked account', async () => {
    const { store, call } = await shop();
    expect((await call('POST', '/sessions', undefined, { email: alice.email, password: 'wrong' })).status).toBe(401);

    await store.recordLoginFailures(alice.id, 0, 2_000);
    expect((await call('POST', '/sessions', undefined, { email: alice.email, password: 'correct horse' })).status).toBe(429);
  });

  it("shows the signed-in customer's profile with their addresses", async () => {
    const { call } = await shop();
    await call('POST', '/customers/me/addresses', asAlice, home);

    expect(await call('GET', '/customers/me', asAlice)).toEqual({
      status: 200,
      body: { id: 'c-alice', email: alice.email, name: 'Alice', addresses: [{ id: 'id-1', ...home, preference: 'DEFAULT' }] },
    });
  });

  it('refuses the profile with 401 without a customer token', async () => {
    const { call } = await shop();

    expect((await call('GET', '/customers/me')).status).toBe(401);
    expect((await call('GET', '/customers/me', asSupport)).status).toBe(401);
  });

  it('answers 400 to an invalid address and 404 to choosing an address that is not the customer’s', async () => {
    const { call } = await shop();
    await call('POST', '/customers/me/addresses', asBob, home);

    expect((await call('POST', '/customers/me/addresses', asAlice, { ...home, postalCode: 'x' })).status).toBe(400);
    expect((await call('POST', '/customers/me/addresses/id-1/default', asAlice)).status).toBe(404);
    expect((await call('POST', '/customers/me/addresses/id-1/default', asBob)).status).toBe(200);
  });

  it('lets support read any account, and a customer only their own', async () => {
    const { call } = await shop();

    expect((await call('GET', '/customers/c-bob', asSupport)).status).toBe(200);
    expect((await call('GET', '/customers/c-alice', asAlice)).status).toBe(200);
    expect((await call('GET', '/customers/c-bob', asAlice)).status).toBe(403);
    expect((await call('GET', '/customers/c-nobody', asAlice)).status).toBe(403);
    expect((await call('GET', '/customers/c-nobody', asSupport)).status).toBe(404);
    expect((await call('GET', '/customers/c-bob')).status).toBe(401);
  });

  it('deletes the signed-in account, after which its token no longer works', async () => {
    const { dependencies, call } = await shop();

    expect(await call('DELETE', '/customers/me', asAlice)).toEqual({ status: 204, body: undefined });
    expect(dependencies.events.published).toEqual([{ type: 'CustomerDeleted', payload: { customerId: 'c-alice', email: alice.email } }]);
    expect((await call('GET', '/customers/me', asAlice)).status).toBe(401);
  });

  it('gives a service with the right the default address of a customer named by e-mail, and 404 when there is none', async () => {
    const { call } = await shop();
    await call('POST', '/customers/me/addresses', asAlice, home);

    expect(await call('GET', '/delivery-addresses/alice%40demo-shop.test', asShipping)).toEqual({
      status: 200,
      body: { id: 'id-1', ...home, preference: 'DEFAULT' },
    });
    expect((await call('GET', '/delivery-addresses/bob%40demo-shop.test', asShipping)).status).toBe(404);
  });

  it('refuses the default address with 401 without a token and 403 without the right', async () => {
    const { call } = await shop();

    expect((await call('GET', '/delivery-addresses/alice%40demo-shop.test')).status).toBe(401);
    expect((await call('GET', '/delivery-addresses/alice%40demo-shop.test', asServiceWithoutRight)).status).toBe(403);
    expect((await call('GET', '/delivery-addresses/alice%40demo-shop.test', asAlice)).status).toBe(403);
  });

  it('answers 404 to an unknown route', async () => {
    const { call } = await shop();
    expect((await call('PUT', '/customers/me')).status).toBe(404);
  });
});
