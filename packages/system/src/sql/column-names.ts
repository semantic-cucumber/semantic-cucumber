import { SliceObservable, type RowKey } from './slice';
import type { Row } from './clients/sql-client';
import type { StateObservable } from '../core/state';
import type { Where } from './where';

/** The column each property of an entry is stored in. A property left out keeps its own name. */
export type Columns<R> = { readonly [P in keyof R]?: string };

/** Translates between the properties a domain speaks in and the columns its store holds. */
export class ColumnNames<R> {
  private readonly columnOf: ReadonlyMap<string, string>;
  private readonly propertyOf: ReadonlyMap<string, string>;

  constructor(columns: Columns<R> = {}) {
    const pairs = Object.entries(columns).filter((pair): pair is [string, string] => typeof pair[1] === 'string');
    this.columnOf = new Map(pairs);
    this.propertyOf = new Map(pairs.map(([property, column]) => [column, property]));
  }

  toProperties(row: Row): R {
    return renameKeys(row, (column) => this.propertyOf.get(column) ?? column) as R;
  }

  toColumns(entry: Partial<R>): Row {
    return renameKeys(entry as Row, (property) => this.column(property));
  }

  /** A dotted key follows a path inside a JSON column: only its first segment is a property. */
  whereInColumns(where: Where): Where {
    return renameKeys(where, (path) => {
      const [property = path, ...inside] = path.split('.');
      return [this.column(property), ...inside].join('.');
    }) as Where;
  }

  /** The slice read in columns, seen in properties — identified by the key the domain named. */
  renamedSlice(inColumns: StateObservable<Row>, key?: RowKey<R>): StateObservable<R & object> {
    return new SliceObservable<R & object>(
      inColumns.name,
      async () => (await inColumns.mark()).map((row) => this.toProperties(row) as R & object),
      key as RowKey<R & object> | undefined,
      inColumns.fingerprint,
    );
  }

  column(property: string): string {
    return this.columnOf.get(property) ?? property;
  }
}

function renameKeys(source: Readonly<Record<string, unknown>>, rename: (name: string) => string): Row {
  return Object.fromEntries(Object.entries(source).map(([name, value]) => [rename(name), value])) as Row;
}
