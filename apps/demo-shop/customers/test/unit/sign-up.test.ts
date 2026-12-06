import { describe, expect, it } from 'vitest';

import { verifyPassword } from '../../src/passwords.ts';
import { parseSignUp, signUp } from '../../src/sign-up.ts';
import { InMemoryCustomerStore, RecordingPublisher } from './in-memory-customer-store.ts';

const valid = { email: 'Alice@Demo-Shop.test', name: ' Alice ', password: 'correct horse' };

function dependencies() {
  return { accounts: new InMemoryCustomerStore(), events: new RecordingPublisher(), newCustomerId: () => 'c-1' };
}

describe('reading a sign-up', () => {
  it('keeps the e-mail in lower case and the name trimmed', () => {
    expect(parseSignUp(valid)).toEqual({ request: { email: 'alice@demo-shop.test', name: 'Alice', password: 'correct horse' } });
  });

  it.each([
    ['a body that is not an object', undefined],
    ['an e-mail that is not one', { ...valid, email: 'alice' }],
    ['an empty name', { ...valid, name: '  ' }],
    ['a password shorter than eight characters', { ...valid, password: 'short' }],
  ])('refuses %s', (_label, body) => {
    expect(parseSignUp(body)).toHaveProperty('error');
  });
});

describe('signing up', () => {
  it('creates an active account with a hashed password, and announces it', async () => {
    const deps = dependencies();

    const outcome = await signUp({ email: 'alice@demo-shop.test', name: 'Alice', password: 'correct horse' }, deps);

    const stored = deps.accounts.customers.get('c-1')!;
    expect(outcome).toEqual({ customer: stored });
    expect(stored).toMatchObject({ email: 'alice@demo-shop.test', status: 'ACTIVE', failedLogins: 0, lockedUntil: null });
    expect(verifyPassword('correct horse', stored.passwordHash)).toBe(true);
    expect(deps.events.published).toEqual([
      { type: 'CustomerRegistered', payload: { customerId: 'c-1', email: 'alice@demo-shop.test', name: 'Alice' } },
    ]);
  });

  it('refuses an e-mail already used, without writing or announcing anything', async () => {
    const deps = dependencies();
    await signUp({ email: 'alice@demo-shop.test', name: 'Alice', password: 'correct horse' }, deps);
    deps.events.published.length = 0;

    const outcome = await signUp({ email: 'alice@demo-shop.test', name: 'Other', password: 'another one' }, { ...deps, newCustomerId: () => 'c-2' });

    expect(outcome).toEqual({ emailTaken: true });
    expect(deps.accounts.customers.has('c-2')).toBe(false);
    expect(deps.events.published).toEqual([]);
  });
});
