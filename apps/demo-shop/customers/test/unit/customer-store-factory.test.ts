import { describe, expect, it } from 'vitest';

import { createCustomerStore } from '../../src/customer-store-factory.ts';
import { MySqlCustomerStore } from '../../src/mysql-customer-store.ts';
import { PostgresCustomerStore } from '../../src/postgres-customer-store.ts';

describe('choosing the customer store from the database URL', () => {
  it('stores the accounts in MySQL for a mysql:// URL', () => {
    expect(createCustomerStore('mysql://root:root@localhost:3307/shop')).toBeInstanceOf(MySqlCustomerStore);
  });

  it('stores the accounts in Postgres for a postgres:// URL', () => {
    expect(createCustomerStore('postgres://shop:shop@localhost:5433/shop')).toBeInstanceOf(PostgresCustomerStore);
  });

  it('refuses an engine the service has no adapter for', () => {
    expect(() => createCustomerStore('mongodb://localhost:27017/shop')).toThrow('mongodb://');
  });
});
