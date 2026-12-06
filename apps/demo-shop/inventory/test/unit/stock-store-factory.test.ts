import { describe, expect, it } from 'vitest';

import { MySqlStockStore } from '../../src/mysql-stock-store.ts';
import { PostgresStockStore } from '../../src/postgres-stock-store.ts';
import { createStockStore } from '../../src/stock-store-factory.ts';

describe('choosing the stock store from the database URL', () => {
  it('stores the stock in MySQL for a mysql:// URL', () => {
    expect(createStockStore('mysql://root:root@localhost:3307/shop')).toBeInstanceOf(MySqlStockStore);
  });

  it('stores the stock in Postgres for a postgres:// URL', () => {
    expect(createStockStore('postgres://shop:shop@localhost:5433/shop')).toBeInstanceOf(PostgresStockStore);
  });

  it('refuses an engine the service has no adapter for', () => {
    expect(() => createStockStore('mongodb://localhost:27017/shop')).toThrow('mongodb://');
  });
});
