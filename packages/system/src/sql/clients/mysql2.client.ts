import { loadOptional } from '../../drivers/interop';
import type { Row, SqlClient, SqlValue } from './sql-client';

/**
 * `mysql2` is an optional dependency loaded on first use: its absence gives a sentence rather than a `Cannot find
 * module` when the support loads. The connection is lazy: opening in the constructor would cost a database to whoever
 * never reads one, and make construction async.
 */
export function mysql2Client(url: string): SqlClient {
  // The opening is kept, not the connection: queries sent together would otherwise each open one.
  let connection: Promise<Mysql2Connection> | null = null;

  const connect = (): Promise<Mysql2Connection> => {
    if (connection !== null) return connection;
    const opening: Promise<Mysql2Connection> = createConnection(url).then(
      (opened) => {
        // A server that goes away emits 'error' on the idle connection; unheard, it ends the process.
        opened.on('error', () => {
          if (connection === opening) connection = null;
        });
        return opened;
      },
      (error: unknown) => {
        // A failed connection is not kept: the next query retries instead of replaying the error.
        if (connection === opening) connection = null;
        throw error;
      },
    );
    connection = opening;
    return opening;
  };

  return {
    async query(sql: string, params: readonly SqlValue[]): Promise<Row[]> {
      const [rows] = await (await connect()).execute(sql, [...params]);
      // `execute` returns rows or a write report; only rows are an observation.
      return Array.isArray(rows) ? (rows as Row[]) : [];
    },

    async close(): Promise<void> {
      if (connection === null) return;
      const open = connection;
      connection = null;
      await (await open).end();
    },
  };
}

interface Mysql2Connection {
  execute(sql: string, params: SqlValue[]): Promise<[unknown, unknown]>;
  query(sql: string): Promise<[unknown, unknown]>;
  on(event: 'error', listener: (error: Error) => void): unknown;
  end(): Promise<void>;
}

interface Mysql2Module {
  createConnection(config: { uri: string; timezone: string }): Promise<Mysql2Connection>;
}

async function createConnection(url: string): Promise<Mysql2Connection> {
  const mysql = await loadOptional<Mysql2Module>('mysql2/promise', 'createConnection', 'npm i -D mysql2');
  // A DATETIME holds no zone. Read and written as UTC, it means the same on every machine, not the local time of the
  // one running the tests. The session in UTC does the same for a TIMESTAMP, which the server converts by its own zone.
  const connection = await mysql.createConnection({ uri: url, timezone: 'Z' });
  await connection.query("SET time_zone = '+00:00'");
  return connection;
}
