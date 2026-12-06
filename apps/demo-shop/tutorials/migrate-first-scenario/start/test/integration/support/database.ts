import { createPool, type RowDataPacket } from 'mysql2/promise';

import { environment } from './environment';

export interface OrderRow {
  readonly sku: string;
  readonly quantity: number;
  readonly status: string;
}

const pool = createPool(environment.database);

export async function deleteAllOrders(): Promise<void> {
  await pool.execute('DELETE FROM orders');
}

export async function findOrders(): Promise<OrderRow[]> {
  const [rows] = await pool.execute<RowDataPacket[]>('SELECT sku, quantity, status FROM orders');
  return rows as OrderRow[];
}

export async function closeDatabase(): Promise<void> {
  await pool.end();
}
