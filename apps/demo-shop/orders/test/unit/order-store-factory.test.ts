import { describe, expect, it } from 'vitest';

import { MySqlOrderStore } from '../../src/mysql-order-store.ts';
import { createOrderStore } from '../../src/order-store-factory.ts';
import { PostgresOrderStore } from '../../src/postgres-order-store.ts';

describe('choosing the order store from the database URL', () => {
  it('stores the orders in MySQL for a mysql:// URL', () => {
    expect(createOrderStore('mysql://root:root@localhost:3307/shop')).toBeInstanceOf(MySqlOrderStore);
  });

  it('stores the orders in Postgres for a postgres:// URL', () => {
    expect(createOrderStore('postgres://shop:shop@localhost:5433/shop')).toBeInstanceOf(PostgresOrderStore);
  });

  it('refuses an engine the service has no adapter for', () => {
    expect(() => createOrderStore('mongodb://localhost:27017/shop')).toThrow('mongodb://');
  });
});
