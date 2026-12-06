import { describe, expect, it } from 'vitest';

import type { Customer } from '../../src/customer.ts';
import { hashPassword } from '../../src/passwords.ts';
import { LOCK_DURATION_MS, MAXIMUM_FAILED_LOGINS, parseSignIn, signIn } from '../../src/sign-in.ts';
import { InMemoryCustomerStore } from './in-memory-customer-store.ts';

const NOW = 1_000_000;
const alice: Customer = {
  id: 'c-1',
  email: 'alice@demo-shop.test',
  name: 'Alice',
  passwordHash: hashPassword('correct horse'),
  status: 'ACTIVE',
  failedLogins: 0,
  lockedUntil: null,
};

async function storeWith(customer: Customer): Promise<InMemoryCustomerStore> {
  const accounts = new InMemoryCustomerStore();
  await accounts.insert(customer);
  return accounts;
}

describe('reading credentials', () => {
  it('compares the e-mail without case', () => {
    expect(parseSignIn({ email: 'Alice@demo-shop.test', password: 'x' })).toEqual({ request: { email: 'alice@demo-shop.test', password: 'x' } });
  });

  it('refuses credentials without a password', () => {
    expect(parseSignIn({ email: 'alice@demo-shop.test' })).toHaveProperty('error');
  });
});

describe('signing in', () => {
  it('lets a customer in with the right password', async () => {
    const accounts = await storeWith(alice);

    const outcome = await signIn({ email: alice.email, password: 'correct horse' }, { accounts, now: () => NOW });

    expect(outcome).toEqual({ outcome: 'SIGNED_IN', customer: alice });
  });

  it('rejects a wrong password and counts the failure', async () => {
    const accounts = await storeWith(alice);

    const outcome = await signIn({ email: alice.email, password: 'wrong' }, { accounts, now: () => NOW });

    expect(outcome).toEqual({ outcome: 'REJECTED' });
    expect(accounts.customers.get('c-1')).toMatchObject({ failedLogins: 1, lockedUntil: null });
  });

  it('locks the account for fifteen minutes on the fifth failure in a row', async () => {
    const accounts = await storeWith({ ...alice, failedLogins: MAXIMUM_FAILED_LOGINS - 1 });

    await signIn({ email: alice.email, password: 'wrong' }, { accounts, now: () => NOW });

    expect(accounts.customers.get('c-1')).toMatchObject({ failedLogins: 0, lockedUntil: NOW + LOCK_DURATION_MS });
  });

  it('refuses even the right password while the account is locked', async () => {
    const accounts = await storeWith({ ...alice, lockedUntil: NOW + 1 });

    expect(await signIn({ email: alice.email, password: 'correct horse' }, { accounts, now: () => NOW })).toEqual({ outcome: 'LOCKED' });
  });

  it('lets the customer in once the lock has passed, and clears it', async () => {
    const accounts = await storeWith({ ...alice, lockedUntil: NOW });

    const outcome = await signIn({ email: alice.email, password: 'correct horse' }, { accounts, now: () => NOW });

    expect(outcome.outcome).toBe('SIGNED_IN');
    expect(accounts.customers.get('c-1')).toMatchObject({ failedLogins: 0, lockedUntil: null });
  });

  it.each([
    ['an unknown e-mail', 'nobody@demo-shop.test', alice],
    ['a deleted account', alice.email, { ...alice, status: 'DELETED' as const }],
  ])('rejects %s like a wrong password, without counting anything', async (_label, email, stored) => {
    const accounts = await storeWith(stored);

    expect(await signIn({ email, password: 'correct horse' }, { accounts, now: () => NOW })).toEqual({ outcome: 'REJECTED' });
    expect(accounts.customers.get('c-1')).toMatchObject({ failedLogins: 0 });
  });
});
