import type { DatabaseSync, StatementSync } from 'node:sqlite';

import { type Row, type SqlValue } from '@semantic-cucumber/system';
import { Adapters } from '@semantic-cucumber/system/adapters';

/**
 * A SQLite engine for semantic-cucumber, written outside the library by following
 * the documentation's engine guide only. The driver is Node's own `node:sqlite`: nothing to install.
 *
 * `sqlite:///tmp/shop.db` opens that file; `sqlite://:memory:` a database of its own.
 */
export const sqlite = Adapters.sqlEngine({
  name: 'sqlite',
  schemes: ['sqlite'],
  dialect: sqliteDialect(),
  client: sqliteClient,
});

/**
 * What SQLite writes differently. No fingerprint: SQLite has no hash function, so a watched
 * table is read whole at each mark — slower, always right. Its catalog still names a table's
 * primary key, so an updated row reads as updated rather than as removed and added.
 */
export function sqliteDialect(): Adapters.SqlDialect {
  return {
    engine: 'sqlite',
    quoteIdentifier: (identifier) => `"${identifier}"`,
    placeholder: () => '?',
    jsonText: (column, path) => `json_extract(${column}, '$.${path.join('.')}')`,
    parameter: (value) => {
      // SQLite has no date type: an ISO text sorts and compares as the instant it names.
      if (value instanceof Date) return value.toISOString();
      if (typeof value === 'object' && value !== null) return JSON.stringify(value);
      // node:sqlite binds no boolean: SQLite stores them as 0 and 1 anyway.
      if (typeof value === 'boolean') return value ? 1 : 0;
      return value as SqlValue;
    },
    catalog: {
      primaryKeyOf: (schema, table) => ({
        sql: `SELECT name AS column_name FROM pragma_table_info(?${schema === undefined ? '' : ', ?'}) WHERE pk > 0 ORDER BY pk`,
        params: schema === undefined ? [table] : [table, schema],
      }),
    },
  };
}

/** The path of the database file a `sqlite://` URL names. */
export function sqlitePathOf(url: string): string {
  const path = url.replace(/^sqlite:\/\//i, '');
  // The URL is not echoed: the guide forbids it, even for an engine without password.
  if (path === '') throw new Error('A sqlite:// URL names its file: sqlite:///tmp/shop.db, or sqlite://:memory:.');
  return path;
}

/** The SQL port on `node:sqlite`. The database opens on the first query, never at construction. */
export function sqliteClient(url: string): Adapters.SqlClient {
  const path = sqlitePathOf(url);
  let database: Promise<DatabaseSync> | null = null;

  const open = (): Promise<DatabaseSync> => {
    if (database !== null) return database;
    const opening = openDatabase(path).catch((error: unknown) => {
      // A failed opening is not kept: the next query retries instead of replaying the error.
      if (database === opening) database = null;
      throw error;
    });
    database = opening;
    return opening;
  };

  return {
    async query(sql: string, params: readonly SqlValue[]): Promise<Row[]> {
      const statement = (await open()).prepare(sql);
      if (returnsRows(sql)) return statement.all(...bound(params)) as Row[];
      statement.run(...bound(params));
      return [];
    },

    async close(): Promise<void> {
      if (database === null) return;
      const opened = database;
      database = null;
      (await opened).close();
    },
  };
}

// node:sqlite runs a SELECT with `run` without complaint, and gives nothing back.
function returnsRows(sql: string): boolean {
  return /^\s*(select|with|pragma|values)\b/i.test(sql);
}

function bound(params: readonly SqlValue[]): Parameters<StatementSync['run']> {
  return params as Parameters<StatementSync['run']>;
}

async function openDatabase(path: string): Promise<DatabaseSync> {
  // Asked of the runtime rather than imported: the driver is Node's, and a bundler that does not
  // know node:sqlite yet (Vite) would look for a package.
  const driver = process.getBuiltinModule?.('node:sqlite') as typeof import('node:sqlite') | undefined;
  if (driver === undefined) throw new Error('node:sqlite is not available: the SQLite engine needs Node 22.13 or later.');
  const database = new driver.DatabaseSync(path);
  // The service under test writes to the same file from another connection: wait for its lock.
  database.exec('PRAGMA busy_timeout = 2000');
  return database;
}
