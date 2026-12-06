import { describe, expect, it } from 'vitest';

import { anonymizedEmailOf, deleteAccount } from '../../src/account-deletion.ts';
import type { Customer } from '../../src/customer.ts';
import { InMemoryCustomerStore, RecordingPublisher } from './in-memory-customer-store.ts';

const alice: Customer = {
  id: 'c-1',
  email: 'alice@demo-shop.test',
  name: 'Alice',
  passwordHash: 'scrypt$salt$hash',
  status: 'ACTIVE',
  failedLogins: 0,
  lockedUntil: null,
};

describe('deleting an account', () => {
  it('anonymizes the account, removes its addresses and announces the deletion with the former e-mail', async () => {
    const accounts = new InMemoryCustomerStore();
    const events = new RecordingPublisher();
    await accounts.insert(alice);
    await accounts.insertAddress({ id: 'a-1', customerId: 'c-1', line: 'x', postalCode: '75002', city: 'Paris', preference: 'DEFAULT' });

    await deleteAccount(alice, { accounts, events });

    expect(accounts.customers.get('c-1')).toMatchObject({ email: anonymizedEmailOf('c-1'), status: 'DELETED', passwordHash: '' });
    expect(await accounts.addressesOf('c-1')).toEqual([]);
    expect(events.published).toEqual([{ type: 'CustomerDeleted', payload: { customerId: 'c-1', email: 'alice@demo-shop.test' } }]);
  });

  it('gives every account its own address that cannot receive mail', () => {
    expect(anonymizedEmailOf('c-1')).not.toBe(anonymizedEmailOf('c-2'));
    expect(anonymizedEmailOf('c-1')).toMatch(/@anonymized\.invalid$/);
  });
});
