import type { Adapters } from '../../adapters';
import type { SqlValue } from './sql-client';

export interface SqlDialectShape {
  /** The engine's name, for diagnostics and `driver.engine`: `mysql`, `postgres`, `sqlite`. */
  readonly engine: string;
  /** Quotes a checked identifier. */
  quoteIdentifier(identifier: string): string;
  /** The placeholder of the n-th parameter, 1-based. */
  placeholder(position: number): string;
  /** The text found at a path inside a JSON column, comparable to a parameter. */
  jsonText(quotedColumn: string, path: readonly string[]): string;
  /** A value as the engine's driver takes it: an object becomes the text of a JSON column. */
  parameter(value: unknown): SqlValue;
  /** What the engine's catalog tells of its tables: without it, no row reads as updated and no type is known. */
  readonly catalog?: SqlCatalog;
  /**
   * A cheap change signal, computed by the engine from the columns its catalog lists. Optional: an engine without a
   * hash function (SQLite) omits it, and a watched table is then read whole at each mark.
   */
  readonly fingerprint?: SqlFingerprint;
}

export type SqlDialect = Adapters.SqlDialect;

export interface SqlCatalogShape {
  /** The columns of a table, in order: a query whose rows carry `column_name`. */
  columnsOf?(namespace: string | undefined, table: string): CatalogQuery;
  /**
   * The type of each column of a table, rows carrying `column_name` and `column_type` as the engine writes it
   * (`tinyint(1)`, `bigint`, `jsonb`); without it, a seed reading a DataTable needs the types declared on the table.
   */
  columnTypesOf?(namespace: string | undefined, table: string): CatalogQuery;
  /** The columns of a table's primary key, in order, rows carrying `column_name`; without it, no row reads as updated. */
  primaryKeyOf?(namespace: string | undefined, table: string): CatalogQuery;
  /** The base tables of the current schema, rows carrying `table_name`; without it, no undeclared table is watched. */
  readonly tables?: CatalogQuery;
}

export type SqlCatalog = Adapters.SqlCatalog;

export interface SqlFingerprintShape {
  /** One row `{ n, h }`: the row count and an order-independent hash of the given content, a NULL told from a value. */
  select(content: readonly string[]): string;
}

export type SqlFingerprint = Adapters.SqlFingerprint;

export interface CatalogQueryShape {
  readonly sql: string;
  readonly params: readonly SqlValue[];
}

export type CatalogQuery = Adapters.CatalogQuery;

const toParameter = (value: unknown): SqlValue =>
  typeof value === 'object' && value !== null && !(value instanceof Date) ? JSON.stringify(value) : (value as SqlValue);

export const mysqlDialect: SqlDialect = {
  engine: 'mysql',
  quoteIdentifier: (identifier) => `\`${identifier}\``,
  placeholder: () => '?',
  jsonText: (column, path) => `JSON_UNQUOTE(JSON_EXTRACT(${column}, '$.${path.join('.')}'))`,
  parameter: toParameter,
  catalog: {
    columnsOf: (base, table) => ({
      sql:
        'SELECT COLUMN_NAME AS column_name FROM information_schema.COLUMNS ' +
        `WHERE TABLE_SCHEMA = ${base === undefined ? 'DATABASE()' : '?'} AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION`,
      params: base === undefined ? [table] : [base, table],
    }),
    // COLUMN_TYPE, not DATA_TYPE: only the former tells a TINYINT(1) boolean from an integer.
    columnTypesOf: (base, table) => ({
      sql:
        'SELECT COLUMN_NAME AS column_name, COLUMN_TYPE AS column_type FROM information_schema.COLUMNS ' +
        `WHERE TABLE_SCHEMA = ${base === undefined ? 'DATABASE()' : '?'} AND TABLE_NAME = ?`,
      params: base === undefined ? [table] : [base, table],
    }),
    tables: {
      sql: "SELECT TABLE_NAME AS table_name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'",
      params: [],
    },
    primaryKeyOf: (base, table) => ({
      sql:
        'SELECT COLUMN_NAME AS column_name FROM information_schema.KEY_COLUMN_USAGE ' +
        `WHERE TABLE_SCHEMA = ${base === undefined ? 'DATABASE()' : '?'} AND TABLE_NAME = ? AND CONSTRAINT_NAME = 'PRIMARY' ORDER BY ORDINAL_POSITION`,
      params: base === undefined ? [table] : [base, table],
    }),
  },
  fingerprint: {
    // A sum of each row's CRC32 is order-independent and moves on an update, where COUNT(*) alone would not; a XOR
    // would cancel two equal rows. CONCAT_WS skips a NULL: each value is marked, so (NULL, 'x') is not ('x', NULL).
    select: (content) =>
      `COUNT(*) AS n, COALESCE(SUM(CRC32(CONCAT_WS(0x1f, ${content.map((column) => `COALESCE(CONCAT('v', ${column}), 'n')`).join(', ')}))), 0) AS h`,
  },
};

export const postgresDialect: SqlDialect = {
  engine: 'postgres',
  quoteIdentifier: (identifier) => `"${identifier}"`,
  placeholder: (position) => `$${position}`,
  jsonText: (column, path) => `(${column} #>> '{${path.join(',')}}')`,
  parameter: toParameter,
  catalog: {
    columnsOf: (schema, table) => ({
      sql:
        'SELECT column_name FROM information_schema.columns ' +
        `WHERE table_schema = ${schema === undefined ? 'current_schema()' : '$1'} ` +
        `AND table_name = ${schema === undefined ? '$1' : '$2'} ORDER BY ordinal_position`,
      params: schema === undefined ? [table] : [schema, table],
    }),
    columnTypesOf: (schema, table) => ({
      sql:
        'SELECT column_name, data_type AS column_type FROM information_schema.columns ' +
        `WHERE table_schema = ${schema === undefined ? 'current_schema()' : '$1'} ` +
        `AND table_name = ${schema === undefined ? '$1' : '$2'}`,
      params: schema === undefined ? [table] : [schema, table],
    }),
    tables: {
      sql: "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'",
      params: [],
    },
    primaryKeyOf: (schema, table) => ({
      sql:
        'SELECT kcu.column_name FROM information_schema.table_constraints tc ' +
        'JOIN information_schema.key_column_usage kcu ON kcu.constraint_name = tc.constraint_name ' +
        'AND kcu.table_schema = tc.table_schema AND kcu.table_name = tc.table_name ' +
        `WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = ${schema === undefined ? 'current_schema()' : '$1'} ` +
        `AND tc.table_name = ${schema === undefined ? '$1' : '$2'} ORDER BY kcu.ordinal_position`,
      params: schema === undefined ? [table] : [schema, table],
    }),
  },
  fingerprint: {
    // A sum of a 32-bit hash of each row's text, order-free; concat_ws skips a NULL, so each value is marked.
    select: (content) =>
      `COUNT(*) AS n, COALESCE(SUM(hashtext(concat_ws(chr(31), ${content.map((column) => `coalesce('v' || ${column}::text, 'n')`).join(', ')}))::bigint), 0) AS h`,
  },
};
