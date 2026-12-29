import { columnTypeOfSql, type ColumnType } from './column-types';
import { SliceObservable, type RowKey } from './slice';
import type { Row, SqlClient, SqlValue } from './clients/sql-client';
import type { SqlCatalog, SqlDialect, SqlFingerprint } from './clients/sql-dialect';
import type { StateObservable } from '../core/state';
import { compileWhere, quote, quoteTable, tableNameOf, type Where } from './where';

/** The values of a row to write: a column, or an object stored in a JSON column. */
export type RowValues = Readonly<Record<string, unknown>>;

interface Hashing {
  readonly fingerprint: SqlFingerprint;
  readonly columnsOf: NonNullable<SqlCatalog['columnsOf']>;
}

/**
 * A driver, not a system: it reads and writes, the domain view knows what deserves observing. Its queries are written
 * once against a dialect, so the same view runs on MySQL and Postgres.
 */
export class SqlDriver {
  /** Column names per table, fetched once — the content hash needs the list. */
  private readonly columns = new Map<string, Promise<readonly string[]>>();

  private readonly types = new Map<string, Promise<ReadonlyMap<string, ColumnType>>>();

  /** @internal */
  static of(client: SqlClient, dialect: SqlDialect): SqlDriver {
    return new SqlDriver(client, dialect);
  }

  private constructor(
    private readonly client: SqlClient,
    private readonly dialect: SqlDialect,
  ) {}

  get engine(): string {
    return this.dialect.engine;
  }

  /** The escape hatch for what no equality describes (a join); engine-specific, hence apart. */
  sql<R extends Row = Row>(statement: string, params: readonly SqlValue[] = []): Promise<R[]> {
    return this.client.query(statement, params) as Promise<R[]>;
  }

  rows<R extends Row = Row>(table: string, where: Where = {}): Promise<R[]> {
    const { clause, values } = compileWhere(where, this.dialect);
    return this.sql<R>(`SELECT * FROM ${this.quoteTable(table)}${clause}`, values);
  }

  /**
   * Columns come from the keys: aligning a parameter list on a value list hides an offset from the reader. An object
   * goes to a JSON column.
   */
  async insert(table: string, row: RowValues): Promise<void> {
    const columns = Object.keys(row);
    if (columns.length === 0) throw new Error(`No column to insert into "${table}".`);

    await this.sql(
      `INSERT INTO ${this.quoteTable(table)} (${columns.map((column) => quote(column, this.dialect)).join(', ')}) ` +
        `VALUES (${columns.map((_, index) => this.dialect.placeholder(index + 1)).join(', ')})`,
      Object.values(row).map((value) => this.dialect.parameter(value)),
    );
  }

  async update(table: string, where: Where, values: RowValues): Promise<void> {
    const columns = Object.keys(values);
    if (columns.length === 0) throw new Error(`No column to update in "${table}".`);

    const assignments = columns.map((column, index) => `${quote(column, this.dialect)} = ${this.dialect.placeholder(index + 1)}`);
    const condition = compileWhere(where, this.dialect, columns.length + 1);
    await this.sql(
      `UPDATE ${this.quoteTable(table)} SET ${assignments.join(', ')}${condition.clause}`,
      [...Object.values(values).map((value) => this.dialect.parameter(value)), ...condition.values],
    );
  }

  /** To prepare a scenario, never to observe one. */
  async deleteAll(table: string, where: Where = {}): Promise<void> {
    const { clause, values } = compileWhere(where, this.dialect);
    await this.sql(`DELETE FROM ${this.quoteTable(table)}${clause}`, values);
  }

  /** Without `key`, a modification counts as a removal and an addition. */
  table<R extends Row = Row>(table: string, where: Where = {}, key?: RowKey<R>): StateObservable<R> {
    const { clause, values } = compileWhere(where, this.dialect);
    const hashing = this.hashing();
    return new SliceObservable<R>(
      `${this.dialect.engine}:${table}`,
      () => this.sql<R>(`SELECT * FROM ${this.quoteTable(table)}${clause}`, values),
      key,
      // A table has a name, so its rows can be fingerprinted cheaply — when the engine can hash.
      hashing === undefined ? undefined : () => this.fingerprintOf(hashing, table, clause, values),
    );
  }

  /** The base tables of the database, to watch what no view declares; none where no fingerprint is cheap. */
  async tables(): Promise<readonly string[]> {
    const catalog = this.hashing() === undefined ? undefined : this.dialect.catalog?.tables;
    if (catalog === undefined) return [];
    const rows = await this.sql<{ table_name: string }>(catalog.sql, catalog.params);
    return rows.map((row) => row.table_name);
  }

  /** The columns of a table's primary key, in order; none where the table has no key or the catalog says nothing. */
  async primaryKey(table: string): Promise<readonly string[]> {
    const { base, table: bare } = tableNameOf(table);
    const catalog = this.dialect.catalog?.primaryKeyOf?.(base, bare);
    if (catalog === undefined) return [];
    const rows = await this.sql<{ column_name: string }>(catalog.sql, catalog.params);
    return rows.map((row) => row.column_name);
  }

  /** The type of each column, read once per table; undefined where the engine's catalog does not tell it. */
  columnTypes(table: string): Promise<ReadonlyMap<string, ColumnType>> | undefined {
    const known = this.types.get(table);
    if (known !== undefined) return known;

    const { base, table: bare } = tableNameOf(table);
    const catalog = this.dialect.catalog?.columnTypesOf?.(base, bare);
    if (catalog === undefined) return undefined;

    const asked = this.sql<{ column_name: string; column_type: string }>(catalog.sql, catalog.params).then(
      (rows) => new Map(rows.map((row) => [row.column_name, columnTypeOfSql(row.column_type)])),
    );
    this.types.set(table, asked);
    return asked;
  }

  select<R extends Row = Row>(
    name: string,
    statement: string,
    params: readonly SqlValue[] = [],
    key?: RowKey<R>,
  ): StateObservable<R> {
    return new SliceObservable<R>(name, () => this.sql<R>(statement, params), key);
  }

  /** @internal */
  close(): Promise<void> {
    return this.client.close();
  }

  private quoteTable(table: string): string {
    return quoteTable(table, this.dialect);
  }

  /**
   * A cheap change signal for a slice: count + a content hash, one scalar row. Reading a
   * scalar beats reading the rows, so a declared table can be watched every scenario.
   */
  /** An engine hashes a table only through the columns its catalog lists. */
  private hashing(): Hashing | undefined {
    const { fingerprint, catalog } = this.dialect;
    const columnsOf = catalog?.columnsOf;
    return fingerprint === undefined || columnsOf === undefined ? undefined : { fingerprint, columnsOf };
  }

  private async fingerprintOf({ fingerprint, columnsOf }: Hashing, table: string, clause: string, values: readonly SqlValue[]): Promise<string> {
    const columns = await this.columnsOf(table, columnsOf);
    const content = columns.map((column) => quote(column, this.dialect));
    const [row] = await this.sql<{ n: number | string; h: number | string }>(
      `SELECT ${fingerprint.select(content)} FROM ${this.quoteTable(table)}${clause}`,
      values,
    );
    return `${row?.n ?? 0}:${row?.h ?? 0}`;
  }

  private columnsOf(table: string, columnsOf: NonNullable<SqlCatalog['columnsOf']>): Promise<readonly string[]> {
    const known = this.columns.get(table);
    if (known !== undefined) return known;

    const { base, table: bare } = tableNameOf(table);
    const catalog = columnsOf(base, bare);
    const asked = this.sql<{ column_name: string }>(catalog.sql, catalog.params).then((rows) =>
      rows.map((row) => row.column_name),
    );

    this.columns.set(table, asked);
    return asked;
  }
}
