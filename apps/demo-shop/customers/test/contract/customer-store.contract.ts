import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { AccountStore, AddressStore, Customer } from '../../src/customer.ts';

export interface CustomerStoreFixture {
  readonly store: AccountStore & AddressStore;
  remove(customerId: string): Promise<void>;
  close(): Promise<void>;
}

// One suite, played against every adapter: a failure names the adapter that breaks
// the port, where an integration test would only see a wrong status.
export function describeCustomerStoreContract(
  engine: string,
  databaseUrl: string | undefined,
  connect: (databaseUrl: string) => CustomerStoreFixture,
): void {
  describe.skipIf(databaseUrl === undefined)(`the customer store on ${engine}`, () => {
    let fixture: CustomerStoreFixture;
    const insertedIds: string[] = [];

    beforeAll(() => {
      fixture = connect(databaseUrl!);
    });

    afterEach(async () => {
      await Promise.all(insertedIds.splice(0).map((customerId) => fixture.remove(customerId)));
    });

    afterAll(async () => {
      await fixture.close();
    });

    // An address id of the column's 36 characters, ordered by its suffix.
    function addressIdOf(customer: Customer, suffix: string): string {
      return `${customer.id.slice(0, 34)}-${suffix}`;
    }

    async function insertedCustomer(): Promise<Customer> {
      const id = randomUUID();
      const customer: Customer = {
        id,
        email: `${id}@demo-shop.test`,
        name: 'Alice',
        passwordHash: 'scrypt$salt$hash',
        status: 'ACTIVE',
        failedLogins: 0,
        lockedUntil: null,
      };
      insertedIds.push(id);
      await fixture.store.insert(customer);
      return customer;
    }

    it('finds a recorded account by its id and by its e-mail', async () => {
      const customer = await insertedCustomer();

      expect(await fixture.store.findById(customer.id)).toEqual(customer);
      expect(await fixture.store.findByEmail(customer.email)).toEqual(customer);
    });

    it('finds nothing for an unknown account', async () => {
      expect(await fixture.store.findById(randomUUID())).toBeUndefined();
    });

    it('keeps the failed logins and a lock as a number of milliseconds', async () => {
      const customer = await insertedCustomer();

      await fixture.store.recordLoginFailures(customer.id, 0, 1_760_000_000_000);

      expect(await fixture.store.findById(customer.id)).toMatchObject({ failedLogins: 0, lockedUntil: 1_760_000_000_000 });
    });

    it('lists the addresses of a customer and moves the default between them', async () => {
      const customer = await insertedCustomer();
      const address = { customerId: customer.id, line: '1 rue de la Paix', postalCode: '75002', city: 'Paris' };
      await fixture.store.insertAddress({ ...address, id: addressIdOf(customer, 'a'), preference: 'DEFAULT' });
      await fixture.store.insertAddress({ ...address, id: addressIdOf(customer, 'b'), preference: 'OTHER' });

      await fixture.store.makeDefault(customer.id, addressIdOf(customer, 'b'));

      const preferences = (await fixture.store.addressesOf(customer.id)).map((stored) => [stored.id, stored.preference]);
      expect(preferences).toEqual([
        [addressIdOf(customer, 'a'), 'OTHER'],
        [addressIdOf(customer, 'b'), 'DEFAULT'],
      ]);
    });

    it('anonymizes an account and removes its addresses', async () => {
      const customer = await insertedCustomer();
      await fixture.store.insertAddress({ id: addressIdOf(customer, 'a'), customerId: customer.id, line: 'x', postalCode: '75002', city: 'Paris', preference: 'DEFAULT' });

      await fixture.store.anonymize(customer.id, `deleted-${customer.id}@anonymized.invalid`);

      expect(await fixture.store.findById(customer.id)).toMatchObject({
        email: `deleted-${customer.id}@anonymized.invalid`,
        name: 'Deleted customer',
        passwordHash: '',
        status: 'DELETED',
      });
      expect(await fixture.store.addressesOf(customer.id)).toEqual([]);
    });
  });
}
