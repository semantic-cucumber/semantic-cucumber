import type { StoredTable } from '@semantic-cucumber/system';

export function isSliceOf(slice: StoredTable, table: StoredTable): boolean {
  return slice.sliced && !table.sliced && table.database === slice.database && table.table === slice.table;
}

type Stored = { readonly storedTable?: StoredTable };

// One change, one hole: the table names it, while a hole on the slice alone would leave out a row changed outside it.
export function withoutSlicesOfReportedTables<System extends Stored>(reported: readonly System[]): System[] {
  const tables = reported.flatMap(({ storedTable }) => (storedTable === undefined ? [] : [storedTable]));
  return reported.filter(({ storedTable: slice }) => slice === undefined || !tables.some((table) => isSliceOf(slice, table)));
}
