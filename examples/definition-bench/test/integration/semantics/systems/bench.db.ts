import { Systems, table } from '@semantic-cucumber/system';

export type ItemRow = { id: string; name: string };
export type JournalRow = { entry: string };

class BenchDb extends Systems.SqlDatabase.with({
  name: 'db:bench',
  tables: {
    items: table<ItemRow>('items', { key: 'id' }),
    // No key: its rows are only added or removed, never changed.
    journal: table<JournalRow>('journal'),
  },
}) {
  async reset(): Promise<void> {
    await this.driver.deleteAll('items');
    await this.driver.deleteAll('journal');
  }
}

export const benchDb = BenchDb.create();
