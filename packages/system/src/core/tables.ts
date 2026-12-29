import { ColumnNames, type Columns } from '../sql/column-names';
import type { ColumnType, ColumnTypes } from '../sql/column-types';
import { cellValue, isCellTable, type CellTable } from '../sql/seed-cells';
import type { NamedPartsDelta } from './composite';
import { declaredState, type ChangeGenre } from './declared-state';
import { DEFAULT_INSTANCE, documentDriver, sqlDriver } from '../drivers/driver-registry';
import type { DocumentDriver } from '../document/document.driver';
import type { RowKey } from '../sql/slice';
import type { Row } from '../sql/clients/sql-client';
import type { SqlDriver } from '../sql/sql.driver';
import type { StateObservable } from './state';
import type { Observable, ObservedAs, System } from './system';
import type { RowFilter, Where } from '../sql/where';
import { creatableOnlyByDeclaration, declareView, type DeclarationSeal, type DeclaredView } from './view-declaration';
import type { ViewSettings } from './declared-views';
import type { BUILT_BY_SEMANTIC_CUCUMBER } from './built-by-library';

export interface TableSource {
  table<R extends Row>(table: string, where?: Where, key?: RowKey<R>): StateObservable<R>;
  insert(table: string, row: Row): Promise<void>;
  /** The type of each column, by its name; absent or undefined where the store does not tell it. */
  columnTypes?(table: string): Promise<ReadonlyMap<string, ColumnType>> | undefined;
}

/** Without `key`, a modified row changes identity: there is no `updated` facet, and the compiler says so. */
export interface TableDeclaration<R extends Row = Row> {
  readonly table: string;
  readonly where?: RowFilter<R>;
  readonly key?: RowKey<R>;
  readonly columns?: Columns<R>;
  /** Read before the engine's catalog by a seed from a DataTable: the only types an engine without one knows. */
  readonly types?: ColumnTypes<R>;
  /**
   * Never set at runtime: carries the row type to the facets, since `keyof R` alone does not let `R` be
   * inferred and a facet would yield anonymous `Row`s. Left in the published declarations for the same reason.
   */
  readonly row?: R;
}

/**
 * Two overloads rather than an optional `key?:`: the key's presence decides whether `updated` exists, which `key?:`
 * would hide from the compiler.
 *
 * ```ts
 * request: table<AccessRequestRow>('access_request', { key: 'id' }),
 * lines:   table<OrderLineRow>('order_lines', { key: ['order_id', 'sku'] }),
 * free:    table<FreeRow>('free'),                                     // no key, no `updated`
 * stock:   table<StockEntry>('stock_entry', {
 *            key: 'warehouseId',
 *            columns: { warehouseId: 'warehouse_id', binCode: 'bin_code' },  // the rows read as entries
 *          }),
 * ```
 */
export function table<R extends Row>(
  name: string,
  options: { readonly key: RowKey<R>; readonly where: NoInfer<RowFilter<R>>; readonly columns?: Columns<NoInfer<R>>; readonly types?: ColumnTypes<NoInfer<R>> },
): TableDeclaration<R> & { readonly key: RowKey<R>; readonly where: RowFilter<R> };
export function table<R extends Row>(
  name: string,
  options: { readonly key?: undefined; readonly where: NoInfer<RowFilter<R>>; readonly columns?: Columns<NoInfer<R>>; readonly types?: ColumnTypes<NoInfer<R>> },
): TableDeclaration<R> & { readonly where: RowFilter<R> };
export function table<R extends Row>(
  name: string,
  options: { readonly key: RowKey<R>; readonly where?: NoInfer<RowFilter<R>>; readonly columns?: Columns<NoInfer<R>>; readonly types?: ColumnTypes<NoInfer<R>> },
): TableDeclaration<R> & { readonly key: RowKey<R> };
export function table<R extends Row>(
  name: string,
  options?: { readonly where?: NoInfer<RowFilter<R>>; readonly columns?: Columns<NoInfer<R>>; readonly types?: ColumnTypes<NoInfer<R>> },
): TableDeclaration<R>;
export function table<R extends Row>(
  name: string,
  options: { readonly key?: RowKey<R>; readonly where?: NoInfer<RowFilter<R>>; readonly columns?: Columns<NoInfer<R>>; readonly types?: ColumnTypes<NoInfer<R>> } = {},
): TableDeclaration<R> {
  refuseUndefinedFilter(name, options.where);
  return { table: name, where: options.where, key: options.key, columns: options.columns, types: options.types };
}

/** `table()` for documents, under its own name so the model reads in the declaration. */
export function collection<D extends Row>(
  name: string,
  options: { readonly key: RowKey<D>; readonly where: NoInfer<RowFilter<D>>; readonly columns?: Columns<NoInfer<D>>; readonly types?: ColumnTypes<NoInfer<D>> },
): TableDeclaration<D> & { readonly key: RowKey<D>; readonly where: RowFilter<D> };
export function collection<D extends Row>(
  name: string,
  options: { readonly key?: undefined; readonly where: NoInfer<RowFilter<D>>; readonly columns?: Columns<NoInfer<D>>; readonly types?: ColumnTypes<NoInfer<D>> },
): TableDeclaration<D> & { readonly where: RowFilter<D> };
export function collection<D extends Row>(
  name: string,
  options: { readonly key: RowKey<D>; readonly where?: NoInfer<RowFilter<D>>; readonly columns?: Columns<NoInfer<D>>; readonly types?: ColumnTypes<NoInfer<D>> },
): TableDeclaration<D> & { readonly key: RowKey<D> };
export function collection<D extends Row>(
  name: string,
  options?: { readonly where?: NoInfer<RowFilter<D>>; readonly columns?: Columns<NoInfer<D>>; readonly types?: ColumnTypes<NoInfer<D>> },
): TableDeclaration<D>;
export function collection<D extends Row>(
  name: string,
  options: { readonly key?: RowKey<D>; readonly where?: NoInfer<RowFilter<D>>; readonly columns?: Columns<NoInfer<D>>; readonly types?: ColumnTypes<NoInfer<D>> } = {},
): TableDeclaration<D> {
  refuseUndefinedFilter(name, options.where);
  return { table: name, where: options.where, key: options.key, columns: options.columns, types: options.types };
}

export type Facets<D, R extends Row> = D extends {
  readonly key: PropertyKey | readonly PropertyKey[];
}
  ? {
      readonly created: Stored<readonly R[], R[]>;
      readonly updated: Stored<readonly R[], { before: R; after: R }[]>;
      readonly removed: Stored<readonly R[], R[]>;
    }
  : {
      readonly created: Stored<readonly R[], R[]>;
      readonly removed: Stored<readonly R[], R[]>;
    };

type Stored<M, D> = ObservedAs<'stored', M, D>;

type RowOf<D> = D extends { readonly row?: infer R } ? (R extends Row ? R : Row) : Row;

/**
 * Any table declaration, whatever its row type. Not `TableDeclaration<Row>`: `key` reads `keyof R`,
 * which makes the declaration invariant in `R`, so a keyless `table<EventRow>(…)` would be refused.
 */
type AnyTableDeclaration = TableDeclaration<any>;

/** The tables (or collections) a view declares, by the name its sentences use. */
export type TableDeclarations = Record<string, AnyTableDeclaration>;

/**
 * Builds the facets of the declared tables of a view. The source is a thunk, never read here:
 * it resolves the driver, and reading it at construction would throw at import, before
 * initSemantics injected the drivers.
 */
function declareTables<T extends TableDeclarations>(view: string, instance: string, source: () => TableSource, declared: T): TableGroup<T> {
  const tables: Record<string, unknown> = {};

  for (const [key, declaration] of Object.entries(declared)) {
    const names = new ColumnNames<Row>(declaration.columns);
    const sliceOf = (): StateObservable<Row> =>
      names.renamedSlice(
        source().table<Row>(declaration.table, names.whereInColumns(checkedFilter(declaration.table, declaration.where))),
        declaration.key as RowKey<Row> | undefined,
      );

    // Absent at runtime, not only in the type: without a key `updated` is always empty, so asserting it always passes.
    const genres: readonly ChangeGenre[] =
      declaration.key === undefined ? ['created', 'removed'] : ['created', 'removed', 'updated'];

    const sliced = Object.keys(declaration.where ?? {}).length > 0;
    const state = declaredState(`${view}.${key}`, sliceOf, genres, { database: view, instance, table: declaration.table, sliced });
    // Assigned, not spread: spreading would read the lazy `fingerprint` getter at import.
    state.insert = sliced
      ? () => Promise.reject(insertThroughSlice(`${view}.${key}`, declaration.table))
      : (entries: Row | readonly Row[] | CellTable, options?: SeedOptions<Row>) =>
          isCellTable(entries)
            ? insertCells(source(), declaration, names, entries, options)
            : insertEntries(source(), declaration.table, names, entries);
    state.rows = async (where: object = {}) => readEntries(source(), declaration.table, names, { ...declaration.where, ...where });
    tables[key] = state;
  }

  return tables as TableGroup<T>;
}

/** The rows as they stand, read and filtered in the domain's properties — the mirror of `insert`. */
async function readEntries(source: TableSource, table: string, names: ColumnNames<Row>, where: object): Promise<Row[]> {
  const rows = await source.table<Row>(table, names.whereInColumns(checkedFilter(table, where))).mark();
  return rows.map((row) => names.toProperties(row));
}

async function insertEntries(source: TableSource, table: string, names: ColumnNames<Row>, entries: Row | readonly Row[]): Promise<void> {
  const all: readonly Row[] = Array.isArray(entries) ? entries : [entries];
  all.forEach((entry) => refuseUndefinedProperty(table, names, entry));
  for (const entry of all) {
    await source.insert(table, names.toColumns(entry));
  }
}

/** A DataTable written row by row, each cell read by the type of its column. */
async function insertCells(
  source: TableSource,
  declaration: AnyTableDeclaration,
  names: ColumnNames<Row>,
  cells: CellTable,
  options: SeedOptions<Row> = {},
): Promise<void> {
  const rows = cells.hashes();
  const typeOf = await writtenProperties(source, declaration, names, Object.keys(rows[0] ?? {}));
  const entries = rows.map((row) => {
    const entry = Object.fromEntries(
      Object.entries(row).flatMap(([property, cell]) => {
        const type = typeOf.get(property);
        return type === undefined ? [] : [[property, cellValue(cell, type, `${declaration.table}.${property}`)]];
      }),
    );
    return { ...defaultsOf(options, entry), ...entry };
  });
  await insertEntries(source, declaration.table, names, entries);
}

function defaultsOf(options: SeedOptions<Row>, entry: Row): Row {
  const { defaults } = options;
  return typeof defaults === 'function' ? defaults(entry) : (defaults ?? {});
}

/**
 * The properties of the DataTable this table holds, with their type. A row of a DataTable may describe one entity
 * projected into several systems: a header this table does not hold belongs to another one, and is left out. The
 * catalog says which columns exist, `types` only how to read them; without a catalog, the declared types are the
 * columns. A DataTable none of whose headers the table holds would write nothing: refused, it is the wrong table.
 */
async function writtenProperties(
  source: TableSource,
  declaration: AnyTableDeclaration,
  names: ColumnNames<Row>,
  properties: readonly string[],
): Promise<ReadonlyMap<string, ColumnType>> {
  const declared: Readonly<Record<string, ColumnType | undefined>> = declaration.types ?? {};
  const catalog = await source.columnTypes?.(declaration.table);
  const typeOf = (property: string): ColumnType | undefined =>
    catalog === undefined
      ? declared[property]
      : catalog.has(names.column(property))
        ? (declared[property] ?? catalog.get(names.column(property)))
        : undefined;

  const written = new Map(properties.flatMap((property) => {
    const type = typeOf(property);
    return type === undefined ? [] : [[property, type] as const];
  }));
  if (written.size === 0 && properties.length > 0) {
    throw catalog === undefined ? undeclaredTypes(declaration.table, properties) : noColumnOfTheTable(declaration.table, properties, catalog);
  }
  return written;
}

function undeclaredTypes(table: string, properties: readonly string[]): Error {
  const example = properties.map((property) => `${property}: 'string'`).join(', ');
  return new Error(
    `${table}.insert: the engine does not tell its columns, and the table declares none of ${quoted(properties)}. ` +
      `Declare the types of those it holds: table('${table}', { types: { ${example} } }) — string, number, boolean, json or date.`,
  );
}

function noColumnOfTheTable(table: string, properties: readonly string[], catalog: ReadonlyMap<string, ColumnType>): Error {
  return new Error(`${table}.insert: none of ${quoted(properties)} is a column of ${table}. Its columns: ${[...catalog.keys()].join(', ')}.`);
}

function quoted(properties: readonly string[]): string {
  return properties.map((property) => `"${property}"`).join(', ');
}

// The driver's own error names neither the table nor the column, and some drivers silently write NULL.
function refuseUndefinedProperty(table: string, names: ColumnNames<Row>, entry: Row): void {
  const property = Object.keys(entry).find((name) => entry[name] === undefined);
  if (property === undefined) return;
  const column = names.column(property);
  throw new Error(
    `${table}.insert: the property "${property}" (column ${column}) is undefined. Leave it out to let the database fill it, or give it null.`,
  );
}

function insertThroughSlice(slice: string, table: string): Error {
  return new Error(`${slice}.insert: this table is a slice of ${table}, declared with where. Declare the whole table to insert into it.`);
}

// A driver would refuse it, or compare the column to null and read nothing without a word.
function refuseUndefinedFilter(table: string, where: object = {}): void {
  const property = Object.entries(where).find(([, value]) => value === undefined)?.[0];
  if (property !== undefined) throw new Error(`${table}: the filter on "${property}" is undefined. Give it a value, or null for an empty column.`);
}

function checkedFilter(table: string, where: object = {}): Where {
  refuseUndefinedFilter(table, where);
  return where as Where;
}

export type TableGroup<T extends Record<string, AnyTableDeclaration>> = {
  readonly [K in keyof T]: TableObservable<T[K], RowOf<T[K]>>;
};

/**
 * The whole is checkable like a facet, `none()` covering the three genres at once. The whole/parts relation is
 * declared (`leaves`), so the observation takes one mark, asserting the whole covers its facets, and the report flags
 * only the facets nobody read.
 */
export type TableObservable<D, R extends Row> = ObservedAs<'stored', readonly R[], NamedPartsDelta<Facets<D, R>>> & (D extends { readonly where: object } ? unknown : Seedable<R>) & {
  readonly leaves: readonly Observable<unknown, unknown>[];
  /** The rows as they stand, in the domain's properties, filtered by property — or a dotted path in a JSON one. */
  rows(where?: RowFilter<R>): Promise<R[]>;
} & Facets<D, R>;

/** A slice is not seedable: a row inserted through it could miss its filter, and be no row of the slice. */
export interface Seedable<R extends Row> {
  /** Prepares a scenario: writes each entry, its properties stored in their declared columns. */
  insert(entries: Partial<R> | readonly Partial<R>[]): Promise<void>;
  /**
   * Prepares a scenario from a DataTable: one row each, a header a property, a cell read by the type of its column
   * (`<null>`, a number, `true`, a JSON, `now`, `3 days ago`); `defaults` fills what the DataTable does not say.
   */
  insert(table: CellTable, options?: SeedOptions<R>): Promise<void>;
}

/** What a seed from a DataTable adds to its cells: the decor's values, never invented by the library. */
export interface SeedOptions<R> {
  readonly defaults?: Partial<R> | ((entry: Partial<R>) => Partial<R>);
}

/** What a SQL view declares, in one object: its name, its database, its tables, what the library does with it. */
export interface SqlDatabaseDeclaration<T extends TableDeclarations> extends ViewSettings {
  readonly name: string;
  /** The database instance of the infra; omitted, the default one. Never an engine. */
  readonly database?: string;
  readonly tables: T;
}

/** What a document view declares, in one object: its name, its database, its collections, what the library does with it. */
export interface DocumentDatabaseDeclaration<T extends TableDeclarations> extends ViewSettings {
  readonly name: string;
  readonly database?: string;
  readonly collections: T;
}

/**
 * MySQL or Postgres, as the infra chooses. No default `reset`, deliberately: declaring what is observed is no licence
 * to erase, and a `DELETE` must read in full in the project.
 */
export abstract class SqlDatabaseSystem implements System {
  // Set by the class `with` builds, never by the corpus.
  declare readonly name: string;
  declare readonly database: string;

  /** Internal state, not a third party: never an outgoing write. */
  readonly family = 'database';

  declare readonly [BUILT_BY_SEMANTIC_CUCUMBER]: true;

  protected constructor(seal: DeclarationSeal, declaration: SqlDatabaseDeclaration<TableDeclarations>) {
    declareView(this, seal, 'SqlDatabase', declaration);
  }

  /** The driver of the view's database, resolved on use — for its own helpers (`rows`, `insert`, `update`…). */
  protected get driver(): SqlDriver {
    return sqlDriver(this.database, this.name);
  }

  /**
   * The base class of a system with methods of your own, instantiated by `create()`.
   *
   * ```ts
   * class Orders extends Systems.SqlDatabase.with({ name: 'orders', tables }) {}
   * const orders = Orders.create();
   * ```
   */
  static with<T extends TableDeclarations>(declaration: SqlDatabaseDeclaration<T>): DeclaredView<SqlDatabaseSystem, { readonly tables: TableGroup<T> }> {
    class Declared extends SqlDatabaseSystem {
      override readonly name = declaration.name;
      override readonly database = declaration.database ?? DEFAULT_INSTANCE;
      readonly tables = declareTables(this.name, this.database, () => this.driver, declaration.tables);

      constructor(seal: DeclarationSeal) {
        super(seal, declaration);
      }
    }
    return creatableOnlyByDeclaration(Declared);
  }

  /**
   * Declares a system in one call, when it needs no method of your own. Otherwise extend `with(…)`.
   *
   * ```ts
   * const orders = Systems.SqlDatabase.create({ name: 'orders', tables });
   * ```
   */
  static create<T extends TableDeclarations>(declaration: SqlDatabaseDeclaration<T>): SqlDatabaseSystem & { readonly tables: TableGroup<T> } {
    return SqlDatabaseSystem.with(declaration).create();
  }
}

/** The contract of `SqlDatabaseSystem` on documents; a view cannot switch model, the type says so, not the run. */
export abstract class DocumentDatabaseSystem implements System {
  declare readonly name: string;
  declare readonly database: string;

  readonly family = 'database';

  declare readonly [BUILT_BY_SEMANTIC_CUCUMBER]: true;

  protected constructor(seal: DeclarationSeal, declaration: DocumentDatabaseDeclaration<TableDeclarations>) {
    declareView(this, seal, 'DocumentDatabase', declaration);
  }

  protected get driver(): DocumentDriver {
    return documentDriver(this.database, this.name);
  }

  /**
   * The base class of a system with methods of your own, instantiated by `create()`.
   *
   * ```ts
   * class Wishlists extends Systems.DocumentDatabase.with({ name: 'wishlists', collections }) {}
   * const wishlists = Wishlists.create();
   * ```
   */
  static with<T extends TableDeclarations>(
    declaration: DocumentDatabaseDeclaration<T>,
  ): DeclaredView<DocumentDatabaseSystem, { readonly collections: TableGroup<T> }> {
    class Declared extends DocumentDatabaseSystem {
      override readonly name = declaration.name;
      override readonly database = declaration.database ?? DEFAULT_INSTANCE;
      readonly collections = declareTables(this.name, this.database, () => this.driver, declaration.collections);

      constructor(seal: DeclarationSeal) {
        super(seal, declaration);
      }
    }
    return creatableOnlyByDeclaration(Declared);
  }

  /**
   * Declares a system in one call, when it needs no method of your own. Otherwise extend `with(…)`.
   *
   * ```ts
   * const wishlists = Systems.DocumentDatabase.create({ name: 'wishlists', collections });
   * ```
   */
  static create<T extends TableDeclarations>(
    declaration: DocumentDatabaseDeclaration<T>,
  ): DocumentDatabaseSystem & { readonly collections: TableGroup<T> } {
    return DocumentDatabaseSystem.with(declaration).create();
  }
}

