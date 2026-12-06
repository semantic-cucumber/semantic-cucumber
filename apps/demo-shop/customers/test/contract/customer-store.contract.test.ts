import { createPool } from 'mysql2/promise';
import { Pool } from 'pg';

import { MySqlCustomerStore } from '../../src/mysql-customer-store.ts';
import { PostgresCustomerStore } from '../../src/postgres-customer-store.ts';
import { describeCustomerStoreContract } from './customer-store.contract.ts';

// Opt-in: these need the bench databases up (`npm run test:contract` in the bench).
describeCustomerStoreContract('mysql', process.env['CONTRACT_MYSQL_URL'], (databaseUrl) => {
  const pool = createPool(databaseUrl);
  return {
    store: new MySqlCustomerStore(pool),
    remove: async (customerId) => {
      await pool.execute('DELETE FROM customer_addresses WHERE customer_id = ?', [customerId]);
      await pool.execute('DELETE FROM customers WHERE id = ?', [customerId]);
    },
    close: () => pool.end(),
  };
});

describeCustomerStoreContract('postgres', process.env['CONTRACT_POSTGRES_URL'], (databaseUrl) => {
  const pool = new Pool({ connectionString: databaseUrl });
  return {
    store: new PostgresCustomerStore(pool),
    remove: async (customerId) => {
      await pool.query('DELETE FROM customer_addresses WHERE customer_id = $1', [customerId]);
      await pool.query('DELETE FROM customers WHERE id = $1', [customerId]);
    },
    close: () => pool.end(),
  };
});
