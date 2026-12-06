import type { SqlDriver } from './sql.driver';

/** The fingerprint of each table, `count:hash`, by table name. */
export type TableFingerprints = ReadonlyMap<string, string>;

/** A table whose fingerprint changed between two instants. */
export interface MovedTable {
  readonly table: string;
  /** Rows gained, or lost when negative; absent where the fingerprint does not lead with a count. */
  readonly countChange?: number;
}

/** Fingerprints whole tables, one scalar read each; none on an engine that cannot hash, where it would read every row. */
export async function fingerprintTables(driver: SqlDriver, tables: readonly string[]): Promise<TableFingerprints> {
  const fingerprints = new Map<string, string>();
  for (const table of tables) {
    const fingerprint = await driver.table(table).fingerprint?.();
    if (fingerprint !== undefined) fingerprints.set(table, fingerprint);
  }
  return fingerprints;
}

export function movedTables(before: TableFingerprints, after: TableFingerprints): MovedTable[] {
  const moved: MovedTable[] = [];
  for (const [table, fingerprint] of after) {
    const previous = before.get(table);
    if (previous === undefined || previous === fingerprint) continue;
    const countChange = countChangeBetween(previous, fingerprint);
    moved.push(countChange === undefined ? { table } : { table, countChange });
  }
  return moved;
}

function countChangeBetween(before: string, after: string): number | undefined {
  const countBefore = rowCountOf(before);
  const countAfter = rowCountOf(after);
  return countBefore === undefined || countAfter === undefined ? undefined : countAfter - countBefore;
}

export function rowCountOf(fingerprint: string): number | undefined {
  const [count] = fingerprint.split(':');
  const parsed = Number(count);
  return count === '' || !Number.isFinite(parsed) ? undefined : parsed;
}
