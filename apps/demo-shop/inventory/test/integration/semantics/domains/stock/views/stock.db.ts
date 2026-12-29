import { Systems, table } from '@semantic-cucumber/system';

export type StockRow = {
  sku: string;
  available: number;
  expected_back: string | null;
};

class StockDb extends Systems.SqlDatabase.with({
  name: 'db:stock',
  tables: {
    stock: table<StockRow>('stock', { key: 'sku' }),
  },
}) {
  async holds(sku: string, available: number, expectedBack: string | null = null): Promise<void> {
    await this.driver.deleteAll('stock', { sku });
    await this.driver.insert('stock', { sku, available, expected_back: expectedBack });
  }

  reset(): Promise<void> {
    return this.driver.deleteAll('stock');
  }
}

export const stockDb = StockDb.create();
