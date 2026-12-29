import { Systems, table } from '@semantic-cucumber/system';

import { hashPassword } from '../../../../../../src/passwords.ts';

export type CustomerRow = {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  status: 'ACTIVE' | 'DELETED';
  failed_logins: number;
  locked_until: number | null;
};

export type AddressRow = {
  id: string;
  customer_id: string;
  line: string;
  postal_code: string;
  city: string;
  preference: 'DEFAULT' | 'OTHER';
};

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

class CustomersDb extends Systems.SqlDatabase.with({
  name: 'db:customers',
  tables: {
    customers: table<CustomerRow>('customers', { key: 'id' }),
    addresses: table<AddressRow>('customer_addresses', { key: 'id' }),
  },
}) {
  async hasAccount(account: { id: string; email: string; name: string; password: string }): Promise<void> {
    await this.tables.customers.insert({
      id: account.id,
      email: account.email,
      name: account.name,
      password_hash: hashPassword(account.password),
      status: 'ACTIVE',
      failed_logins: 0,
    });
  }

  /** The account as customers leaves it after a deletion: anonymized, unable to sign in. */
  async hasDeletedAccount(customerId: string): Promise<void> {
    await this.tables.customers.insert({
      id: customerId,
      email: `deleted-${customerId}@anonymized.invalid`,
      name: 'Deleted customer',
      password_hash: '',
      status: 'DELETED',
      failed_logins: 0,
    });
  }

  /** What five failed sign-ins in a row leave: the account locked for fifteen minutes from now. */
  async lock(customerId: string): Promise<void> {
    await this.driver.update('customers', { id: customerId }, { failed_logins: 0, locked_until: Date.now() + FIFTEEN_MINUTES_MS });
  }

  async hasAddress(address: { id: string; customerId: string; city: string; preference: AddressRow['preference'] }): Promise<void> {
    await this.tables.addresses.insert({
      id: address.id,
      customer_id: address.customerId,
      line: '1 rue de la Paix',
      postal_code: '75002',
      city: address.city,
      preference: address.preference,
    });
  }

  async reset(): Promise<void> {
    await this.driver.deleteAll('customer_addresses');
    await this.driver.deleteAll('customers');
  }
}

export const customersDb = CustomersDb.create();
