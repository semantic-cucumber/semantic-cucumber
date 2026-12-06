import { diffRows } from '../core/row-diff';
import type { Row } from './clients/sql-client';
import type { SqlDriver } from './sql.driver';
import { rowCountOf } from './table-watch';

/** What following a table's rows from step to step needs from a database. */
export interface WatchedRows {
  /** `count:hash`, as `SqlDriver` fingerprints a whole table; none where the engine cannot hash. */
  fingerprint(table: string): Promise<string | undefined>;
  rows(table: string): Promise<readonly Row[]>;
  primaryKey(table: string): Promise<readonly string[]>;
}

export interface RowsLimits {
  /** A table holding more rows is not kept in memory: its change is said by its count. */
  readonly maxRows: number;
  readonly maxChangesPerStep: number;
  /** The length a text is cut at. */
  readonly maxText: number;
}

export type PlainRow = Readonly<Record<string, unknown>>;

export interface RowChange {
  readonly change: 'created' | 'updated' | 'removed';
  /** The primary key's columns and values; absent for a table without one. */
  readonly key?: PlainRow;
  readonly before?: PlainRow;
  readonly after?: PlainRow;
}

export type TableChange =
  | { readonly table: string; readonly kind: 'rows'; readonly changes: readonly RowChange[]; readonly omitted: number }
  | { readonly table: string; readonly kind: 'counted'; readonly countChange: number };

interface KeptTable {
  fingerprint: string | undefined;
  readonly key: readonly string[];
  /** Absent for a table larger than the limit. */
  rows: readonly PlainRow[] | undefined;
}

/**
 * The rows of some tables, followed from one instant to the next: the fingerprint says which tables moved, and
 * only those are read again and compared with the rows kept from the instant before.
 */
export class TableRowsWatch {
  private readonly kept = new Map<string, KeptTable>();

  constructor(
    private readonly source: WatchedRows,
    private readonly tables: readonly string[],
    private readonly limits: RowsLimits,
  ) {}

  async start(): Promise<void> {
    this.kept.clear();
    for (const table of this.tables) {
      const fingerprint = await this.source.fingerprint(table);
      const key = await this.source.primaryKey(table);
      this.kept.set(table, { fingerprint, key, rows: await this.readWithinLimit(table, fingerprint) });
    }
  }

  /** What changed in each table since the last call, or since `start`. */
  async next(): Promise<TableChange[]> {
    const changes: TableChange[] = [];
    for (const [table, kept] of this.kept) {
      const fingerprint = await this.source.fingerprint(table);
      if (fingerprint === kept.fingerprint) continue;
      const rows = await this.readWithinLimit(table, fingerprint);
      const change =
        kept.rows === undefined || rows === undefined
          ? countedChange(table, kept.fingerprint, fingerprint)
          : this.rowsChange(table, kept.key, kept.rows, rows);
      changes.push(change);
      kept.fingerprint = fingerprint;
      kept.rows = rows;
    }
    return changes;
  }

  private async readWithinLimit(table: string, fingerprint: string | undefined): Promise<readonly PlainRow[] | undefined> {
    const count = fingerprint === undefined ? undefined : rowCountOf(fingerprint);
    if (count !== undefined && count > this.limits.maxRows) return undefined;
    const rows = await this.source.rows(table);
    return rows.length > this.limits.maxRows ? undefined : rows.map((row) => plainRow(row, this.limits.maxText));
  }

  private rowsChange(table: string, key: readonly string[], before: readonly PlainRow[], after: readonly PlainRow[]): TableChange {
    const identity = key.length === 0 ? (row: PlainRow) => JSON.stringify(row) : (row: PlainRow) => JSON.stringify(key.map((column) => row[column]));
    const keyOf = (row: PlainRow) => (key.length === 0 ? {} : { key: Object.fromEntries(key.map((column) => [column, row[column]])) });
    const delta = diffRows(before, after, identity);
    const all: RowChange[] = [
      ...delta.created.map((row) => ({ change: 'created' as const, ...keyOf(row), after: row })),
      ...delta.updated.map(({ before: was, after: is }) => ({ change: 'updated' as const, ...keyOf(is), before: was, after: is })),
      ...delta.removed.map((row) => ({ change: 'removed' as const, ...keyOf(row), before: row })),
    ];
    const listed = all.slice(0, this.limits.maxChangesPerStep);
    return { table, kind: 'rows', changes: listed, omitted: all.length - listed.length };
  }
}

/** The rows of a SQL database, as the watch reads them. */
export function sqlRows(driver: SqlDriver): WatchedRows {
  return {
    fingerprint: (table) => driver.table(table).fingerprint?.() ?? Promise.resolve(undefined),
    rows: (table) => driver.rows(table),
    primaryKey: (table) => driver.primaryKey(table),
  };
}

function countedChange(table: string, before: string | undefined, after: string | undefined): TableChange {
  const countBefore = before === undefined ? undefined : rowCountOf(before);
  const countAfter = after === undefined ? undefined : rowCountOf(after);
  return { table, kind: 'counted', countChange: countBefore === undefined || countAfter === undefined ? 0 : countAfter - countBefore };
}

/** A row as the run model can hold it: dates as their ISO text, bytes as base64, long texts cut. */
function plainRow(row: Row, maxText: number): PlainRow {
  return Object.fromEntries(Object.entries(row).map(([column, value]) => [column, plainValue(value, maxText)]));
}

function plainValue(value: unknown, maxText: number): unknown {
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Uint8Array) return Buffer.from(value).toString('base64');
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'string' && value.length > maxText) return `${value.slice(0, maxText)}… (${value.length} characters)`;
  return value;
}
