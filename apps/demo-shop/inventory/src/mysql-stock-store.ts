import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';

import type { Restocking } from './restock.ts';
import type { StockStore } from './reserve-stock.ts';
import type { StockLevel, StockLevels } from './stock-levels.ts';
import { levelOf, type StockRow } from './stock-rows.ts';

export class MySqlStockStore implements StockStore, StockLevels, Restocking {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  // A single conditional UPDATE: two concurrent orders can never both take the last units.
  async tryTake(sku: string, quantity: number): Promise<boolean> {
    const [result] = await this.pool.execute<ResultSetHeader>(
      'UPDATE stock SET available = available - ? WHERE sku = ? AND available >= ?',
      [quantity, sku, quantity],
    );
    return result.affectedRows === 1;
  }

  async available(sku: string): Promise<number> {
    const [rows] = await this.pool.execute<RowDataPacket[]>('SELECT available FROM stock WHERE sku = ?', [sku]);
    return rows.length === 0 ? 0 : Number(rows[0]!['available']);
  }

  async putBack(sku: string, quantity: number): Promise<void> {
    await this.pool.execute('UPDATE stock SET available = available + ? WHERE sku = ?', [quantity, sku]);
  }

  async levelsOf(skus: readonly string[]): Promise<StockLevel[]> {
    if (skus.length === 0) return [];
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT sku, available, expected_back FROM stock WHERE sku IN (?) ORDER BY sku', [skus]);
    return (rows as StockRow[]).map(levelOf);
  }

  async receive(sku: string, quantity: number): Promise<number | undefined> {
    const [result] = await this.pool.execute<ResultSetHeader>('UPDATE stock SET available = available + ?, expected_back = NULL WHERE sku = ?', [quantity, sku]);
    if (result.affectedRows === 0) return undefined;
    return (await this.available(sku)) - quantity;
  }

  async expectBack(sku: string, day: string): Promise<boolean> {
    const [result] = await this.pool.execute<ResultSetHeader>('UPDATE stock SET expected_back = ? WHERE sku = ?', [day, sku]);
    return result.affectedRows === 1;
  }

  async level(sku: string): Promise<StockLevel | undefined> {
    return (await this.levelsOf([sku]))[0];
  }
}
