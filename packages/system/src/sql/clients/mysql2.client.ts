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
  const connection = await mysql.createConnection({ uri: url, timezone: 'Z' }).catch((error: unknown) => {
    throw explained(error);
  });
  await connection.query("SET time_zone = '+00:00'");
  return connection;
}

/**
 * Recent versions of mysql2 no longer ask MySQL 8 for its public key without TLS, and name an option of their own: said
 * here with what the author of a suite holds, the URL. Nothing is turned on for them: the refusal protects a password
 * sent to a remote database.
 */
function explained(error: unknown): unknown {
  if ((error as { code?: unknown } | null)?.code !== 'PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED') return error;
  return new Error(
    'MySQL could not sign the suite in: over a connection without TLS, mysql2 refuses to ask the server for the public key that protects the password. ' +
      'For a local test database, allow it in the URL given to withDatabase: mysql://user:password@localhost:3306/shop?allowPublicKeyRetrieval=true. ' +
      'For a remote one, connect over TLS instead: someone on the network could pass their own key off as the server\'s, and read the password.',
    { cause: error },
  );
}
