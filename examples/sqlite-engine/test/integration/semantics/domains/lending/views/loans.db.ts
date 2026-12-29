import { Systems, table } from '@semantic-cucumber/system';

export type LoanRow = { id: number; book: string; member: string; details: string };

/** The loans of the library, on whatever SQL engine the infra names — SQLite here. */
class LibraryDb extends Systems.SqlDatabase.with({
  name: 'db:library',
  tables: {
    loans: table<LoanRow>('loans', { key: 'id' }),
  },
}) {
  reset(): Promise<void> {
    return this.driver.deleteAll('loans');
  }

  lend(book: string, member: string): Promise<void> {
    return this.driver.insert('loans', { book, member, details: { desk: 'main', weeks: 3 } });
  }
}

export const libraryDb = LibraryDb.create();
