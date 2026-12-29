import { type SqlDriver } from '@semantic-cucumber/system';
import { type Instances, TableRowsWatch, type RowsLimits, type TableChange, type WatchedRows, sqlRows } from '@semantic-cucumber/system/internal';
import type { StepWatcher } from '../observed-steps';
import { bareNameOf, ignoredTables } from './table-names';
import type { Touch } from '../../../model/facts/run/observed-run';
import type { SystemRegistry } from '../../systems/systems';

/** A database of the infra, its rows and the tables it lists. */
export interface ObservedDatabase {
  readonly instance: string;
  readonly source: WatchedRows;
  tables(): Promise<readonly string[]>;
}

/** Decided with the user: what a step's changes keep, the rest counted. */
export const ROW_LIMITS: RowsLimits = { maxRows: 2000, maxChangesPerStep: 50, maxText: 64 * 1024 };

export function sqlDatabases(drivers: Instances<SqlDriver>): ObservedDatabase[] {
  return Object.entries(drivers).map(([instance, driver]) => ({ instance, source: sqlRows(driver), tables: () => driver.tables() }));
}

interface WatchedDatabase {
  readonly instance: string;
  readonly watch: TableRowsWatch;
}

/** The rows of every table a step touched, declared or not: each change under the system it belongs to. */
export class TableTouches implements StepWatcher {
  private watched: readonly WatchedDatabase[] = [];

  constructor(
    private readonly databases: () => readonly ObservedDatabase[],
    private readonly systems: Pick<SystemRegistry, 'declaredStates'>,
    private readonly ignore: readonly string[],
    private readonly limits: RowsLimits,
  ) {}

  async start(): Promise<void> {
    const ignored = ignoredTables(this.ignore);
    const watched: WatchedDatabase[] = [];
    for (const database of this.databases()) {
      const tables = [...(await database.tables()), ...this.declaredElsewhere(database.instance, await database.tables())].filter((table) => !ignored(table));
      const watch = new TableRowsWatch(database.source, tables, this.limits);
      await watch.start();
      watched.push({ instance: database.instance, watch });
    }
    this.watched = watched;
  }

  async next(): Promise<readonly Touch[]> {
    const touched: Touch[] = [];
    for (const { instance, watch } of this.watched) {
      for (const change of await watch.next()) touched.push(...this.touchesOf(instance, change));
    }
    return touched;
  }

  private touchesOf(database: string, change: TableChange): Touch[] {
    const owned = this.ownerOf(database, change.table) ?? {};
    if (change.kind === 'counted') return [{ kind: 'rows', database, table: change.table, countChange: change.countChange, ...owned }];
    const rows: Touch[] = change.changes.map((row) => ({ kind: 'row', database, table: change.table, ...row, ...owned }));
    if (change.omitted > 0) rows.push({ kind: 'unlisted', database, table: change.table, count: change.omitted, ...owned });
    return rows;
  }

  /** The tables the project declares that the catalogue of the current base does not list: another base's. */
  private declaredElsewhere(instance: string, listed: readonly string[]): string[] {
    const bare = new Set(listed);
    const declared = this.systems.declaredStates()
      .map((state) => state.storedTable)
      .filter((stored) => stored?.instance === instance && !bare.has(bareNameOf(stored.table)))
      .map((stored) => stored!.table);
    return [...new Set(declared)];
  }

  /** The view of the whole table names it, rather than a slice of it: its system, and the table's key in it. */
  private ownerOf(instance: string, table: string): { readonly systemKey: string; readonly part: string } | undefined {
    const whole = this.systems.declaredStates().find(
      (state) => state.storedTable?.instance === instance && !state.storedTable.sliced && sameTable(state.storedTable.table, table),
    );
    if (whole?.storedTable === undefined) return undefined;
    const view = whole.storedTable.database;
    return { systemKey: view, part: whole.name.startsWith(`${view}.`) ? whole.name.slice(view.length + 1) : whole.name };
  }
}

function sameTable(declared: string, watched: string): boolean {
  return declared === watched || (!watched.includes('.') && bareNameOf(declared) === watched);
}
