import { createPool, type RowDataPacket } from 'mysql2/promise';
import { Pool } from 'pg';

import { MySqlOrderStore } from '../../src/mysql-order-store.ts';
import { PostgresOrderStore } from '../../src/postgres-order-store.ts';
import { describeOrderStoreContract, type StoredOrder } from './order-store.contract.ts';

const ORDER_COLUMNS = 'customer, sku, quantity, status, unit_price, visibility, packaging';

// Opt-in: these need the bench databases up (`npm run test:contract` in the bench).
describeOrderStoreContract('mysql', process.env['CONTRACT_MYSQL_URL'], (databaseUrl) => {
  const pool = createPool(databaseUrl);
  return {
    store: new MySqlOrderStore(pool),
    readOrder: async (orderId) => {
      const [rows] = await pool.execute<RowDataPacket[]>(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = ?`, [orderId]);
      return rows[0] as StoredOrder | undefined;
    },
    auditEventsOf: async (orderId) => {
      const [rows] = await pool.execute<RowDataPacket[]>('SELECT event FROM audit.order_events WHERE order_id = ?', [orderId]);
      return rows.map((row) => String(row['event']));
    },
    remove: async (orderId) => {
      await pool.execute('DELETE FROM orders WHERE id = ?', [orderId]);
      await pool.execute('DELETE FROM audit.order_events WHERE order_id = ?', [orderId]);
    },
    close: () => pool.end(),
  };
});

describeOrderStoreContract('postgres', process.env['CONTRACT_POSTGRES_URL'], (databaseUrl) => {
  const pool = new Pool({ connectionString: databaseUrl });
  return {
    store: new PostgresOrderStore(pool),
    readOrder: async (orderId) => {
      const result = await pool.query<StoredOrder>(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = $1`, [orderId]);
      return result.rows[0];
    },
    auditEventsOf: async (orderId) => {
      const result = await pool.query<{ event: string }>('SELECT event FROM audit.order_events WHERE order_id = $1', [orderId]);
      return result.rows.map((row) => row.event);
    },
    remove: async (orderId) => {
      await pool.query('DELETE FROM orders WHERE id = $1', [orderId]);
      await pool.query('DELETE FROM audit.order_events WHERE order_id = $1', [orderId]);
    },
    close: () => pool.end(),
  };
});
