import { createPool } from 'mysql2/promise';
import { Pool } from 'pg';

import { MySqlStockStore } from '../../src/mysql-stock-store.ts';
import { PostgresStockStore } from '../../src/postgres-stock-store.ts';
import { describeStockStoreContract } from './stock-store.contract.ts';

// Opt-in: these need the bench databases up (`npm run test:contract` in the bench).
describeStockStoreContract('mysql', process.env['CONTRACT_MYSQL_URL'], (databaseUrl) => {
  const pool = createPool(databaseUrl);
  return {
    store: new MySqlStockStore(pool),
    seed: async (sku, available) => {
      await pool.execute('INSERT INTO stock (sku, available) VALUES (?, ?)', [sku, available]);
    },
    remove: async (sku) => {
      await pool.execute('DELETE FROM stock WHERE sku = ?', [sku]);
    },
    close: () => pool.end(),
  };
});

describeStockStoreContract('postgres', process.env['CONTRACT_POSTGRES_URL'], (databaseUrl) => {
  const pool = new Pool({ connectionString: databaseUrl });
  return {
    store: new PostgresStockStore(pool),
    seed: async (sku, available) => {
      await pool.query('INSERT INTO stock (sku, available) VALUES ($1, $2)', [sku, available]);
    },
    remove: async (sku) => {
      await pool.query('DELETE FROM stock WHERE sku = $1', [sku]);
    },
    close: () => pool.end(),
  };
});
