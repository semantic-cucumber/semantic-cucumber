import { createPool, type Pool, type RowDataPacket } from 'mysql2/promise';

export type StockRow = { sku: string; available: number; expected_back: string | null };

export class StockDatabase {
  private readonly pool: Pool;

  constructor(databaseUrl: string) {
    this.pool = createPool(databaseUrl);
  }

  async deleteAllStock(): Promise<void> {
    await this.query('DELETE FROM stock');
  }

  async holds(sku: string, available: number, expectedBack?: string): Promise<void> {
    await this.query('DELETE FROM stock WHERE sku = ?', [sku]);
    await this.query('INSERT INTO stock (sku, available, expected_back) VALUES (?, ?, ?)', [sku, available, expectedBack ?? null]);
  }

  readStock(): Promise<StockRow[]> {
    return this.query<StockRow>('SELECT sku, available, expected_back FROM stock ORDER BY sku');
  }

  close(): Promise<void> {
    return this.pool.end();
  }

  private async query<Row>(statement: string, parameters: unknown[] = []): Promise<Row[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(statement, parameters);
    return rows as Row[];
  }
}
