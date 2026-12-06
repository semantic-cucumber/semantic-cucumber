import type { Pool } from 'pg';

import type { Restocking } from './restock.ts';
import type { StockStore } from './reserve-stock.ts';
import type { StockLevel, StockLevels } from './stock-levels.ts';
import { levelOf, type StockRow } from './stock-rows.ts';

export class PostgresStockStore implements StockStore, StockLevels, Restocking {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  // A single conditional UPDATE: two concurrent orders can never both take the last units.
  async tryTake(sku: string, quantity: number): Promise<boolean> {
    const result = await this.pool.query(
      'UPDATE stock SET available = available - $1 WHERE sku = $2 AND available >= $1',
      [quantity, sku],
    );
    return result.rowCount === 1;
  }

  async available(sku: string): Promise<number> {
    const result = await this.pool.query<{ available: number }>('SELECT available FROM stock WHERE sku = $1', [sku]);
    return result.rows.length === 0 ? 0 : Number(result.rows[0]!.available);
  }

  async putBack(sku: string, quantity: number): Promise<void> {
    await this.pool.query('UPDATE stock SET available = available + $1 WHERE sku = $2', [quantity, sku]);
  }

  async levelsOf(skus: readonly string[]): Promise<StockLevel[]> {
    if (skus.length === 0) return [];
    const result = await this.pool.query<StockRow>('SELECT sku, available, expected_back FROM stock WHERE sku = ANY($1) ORDER BY sku', [skus]);
    return result.rows.map(levelOf);
  }

  // RETURNING reads the units after the change in the same statement: no other restock comes between.
  async receive(sku: string, quantity: number): Promise<number | undefined> {
    const result = await this.pool.query<{ available: number }>(
      'UPDATE stock SET available = available + $1, expected_back = NULL WHERE sku = $2 RETURNING available',
      [quantity, sku],
    );
    const row = result.rows[0];
    return row === undefined ? undefined : Number(row.available) - quantity;
  }

  async expectBack(sku: string, day: string): Promise<boolean> {
    const result = await this.pool.query('UPDATE stock SET expected_back = $1 WHERE sku = $2', [day, sku]);
    return result.rowCount === 1;
  }

  async level(sku: string): Promise<StockLevel | undefined> {
    return (await this.levelsOf([sku]))[0];
  }
}
