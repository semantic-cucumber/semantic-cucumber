import { loadOptional } from '../../drivers/interop';
import type { Row, SqlClient, SqlValue } from './sql-client';

export function pgClient(url: string): SqlClient {
  let connection: Promise<PgConnection> | null = null;

  // A server that goes away (the run tearing its stack down) makes `pg` emit 'error' on the idle
  // client; unheard, it ends the process. The connection is dropped instead, and reopened on use.
  const connect = (): Promise<PgConnection> => {
    if (connection !== null) return connection;
    const opening: Promise<PgConnection> = openConnection(url, () => {
      if (connection === opening) connection = null;
    }).catch((error: unknown) => {
      // A failed connection is not kept: the next query retries instead of replaying the error.
      if (connection === opening) connection = null;
      throw error;
    });
    connection = opening;
    return opening;
  };

  return {
    async query(sql: string, params: readonly SqlValue[]): Promise<Row[]> {
      const result = await (await connect()).query(sql, params.map(asUtcText));
      return result.rows;
    },

    async close(): Promise<void> {
      if (connection === null) return;
      const open = connection;
      connection = null;
      await (await open).end();
    },
  };
}

interface PgConnection {
  connect(): Promise<void>;
  on(event: 'error', listener: (error: Error) => void): unknown;
  query(sql: string, params: SqlValue[]): Promise<{ rows: Row[] }>;
  end(): Promise<void>;
}

type TypeParser = (text: string) => unknown;

interface PgTypes {
  getTypeParser(oid: number, format?: string): TypeParser;
}

interface PgModule {
  Client: new (config: { connectionString: string; types: PgTypes }) => PgConnection;
  types: PgTypes;
}

const TIMESTAMP_WITHOUT_ZONE = 1114;
const DATE = 1082;

// A timestamp and a date hold no zone: read as UTC, they mean the same on every machine, not the local time of the one
// running the tests. The module's own parsers are left alone, so the project's code using `pg` reads as it always did.
function utcDateTypes(defaults: PgTypes): PgTypes {
  return {
    getTypeParser(oid, format) {
      if (format !== 'binary' && oid === TIMESTAMP_WITHOUT_ZONE) return utcTimestampOf;
      if (format !== 'binary' && oid === DATE) return utcDayOf;
      return defaults.getTypeParser(oid, format);
    },
  };
}

// What no date represents (infinity, a year before Christ) stays the text the server sent.
function utcTimestampOf(text: string): unknown {
  const instant = new Date(`${text.replace(' ', 'T')}Z`);
  return Number.isNaN(instant.getTime()) ? text : instant;
}

function utcDayOf(text: string): unknown {
  const [year, month, day] = text.split('-').map(Number);
  const instant = new Date(0);
  // setUTCFullYear and not Date.UTC, which reads a year below 100 as one of the twentieth century.
  instant.setUTCFullYear(year ?? Number.NaN, (month ?? Number.NaN) - 1, day ?? Number.NaN);
  return Number.isNaN(instant.getTime()) || text.length !== 10 ? text : instant;
}

/** `pg` sends a Date as the local time of the process, which a column without zone keeps as it is. */
function asUtcText(value: SqlValue): SqlValue {
  return value instanceof Date ? value.toISOString() : value;
}

async function openConnection(url: string, onLost: () => void): Promise<PgConnection> {
  const pg = await loadOptional<PgModule>('pg', 'Client', 'npm i -D pg');
  const client = new pg.Client({ connectionString: url, types: utcDateTypes(pg.types) });
  client.on('error', onLost);
  await client.connect();
  return client;
}
