import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mysql2Client } from '../../../src/sql/clients/mysql2.client';
import { pgClient } from '../../../src/sql/clients/pg.client';

/** A database server whose connections the test can lose, as a stack torn down under them. */
const server = vi.hoisted(() => ({ opened: [] as Array<{ url: string; connection: unknown }>, failNextConnect: false, refusal: undefined as Error | undefined }));

vi.mock('../../../src/drivers/interop', async () => {
  const { EventEmitter: Emitter } = await import('node:events');
  class FakeConnection extends Emitter {
    async connect(): Promise<void> {
      if (server.refusal !== undefined) throw server.refusal;
      if (server.failNextConnect) {
        server.failNextConnect = false;
        throw new Error('ECONNREFUSED');
      }
    }
    async query(): Promise<{ rows: unknown[] }> {
      return { rows: [{ ok: 1 }] };
    }
    async execute(): Promise<[unknown, unknown]> {
      return [[{ ok: 1 }], []];
    }
    async end(): Promise<void> {}
  }
  return {
    loadOptional: async (specifier: string) =>
      specifier === 'pg'
        ? {
            Client: class extends FakeConnection {
              constructor(config: { connectionString: string }) {
                super();
                server.opened.push({ url: config.connectionString, connection: this });
              }
            },
          }
        : {
            async createConnection(config: { uri: string }) {
              const connection = new FakeConnection();
              await connection.connect();
              server.opened.push({ url: config.uri, connection });
              return connection;
            },
          },
  };
});

afterEach(() => {
  server.opened.length = 0;
  server.failNextConnect = false;
  server.refusal = undefined;
});

const lose = (index: number): void => {
  (server.opened[index]?.connection as EventEmitter).emit('error', new Error('terminating connection due to administrator command'));
};

describe.each([
  ['pg', pgClient, 'postgres://shop:shop@db:5432/shop'],
  ['mysql2', mysql2Client, 'mysql://root:root@db:3306/shop'],
] as const)('the %s client', (_name, client, url) => {
  it('opens its connection on the first query only, once', async () => {
    const sql = client(url);
    expect(server.opened).toHaveLength(0);

    await sql.query('SELECT 1', []);
    await sql.query('SELECT 1', []);

    expect(server.opened.map((opened) => opened.url)).toEqual([url]);
  });

  it('opens one connection for queries sent together before the first one answers', async () => {
    const sql = client(url);

    await Promise.all([sql.query('SELECT 1', []), sql.query('SELECT 2', []), sql.query('SELECT 3', [])]);

    expect(server.opened.map((opened) => opened.url)).toEqual([url]);
  });

  it('survives a server that goes away, and reconnects on the next query', async () => {
    const sql = client(url);
    await sql.query('SELECT 1', []);

    expect(() => lose(0)).not.toThrow();
    await sql.query('SELECT 1', []);

    expect(server.opened).toHaveLength(2);
  });

  it('does not keep a failed connection: the next query retries', async () => {
    const sql = client(url);
    server.failNextConnect = true;

    await expect(sql.query('SELECT 1', [])).rejects.toThrow('ECONNREFUSED');
    await expect(sql.query('SELECT 1', [])).resolves.toEqual([{ ok: 1 }]);
  });
});

describe('a MySQL that mysql2 refuses to ask for its public key', () => {
  it('says what to add to the URL, keeping the error of mysql2 as its cause', async () => {
    const refusal = Object.assign(new Error('Retrieving that key over a connection without TLS is disabled'), { code: 'PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED' });
    server.refusal = refusal;

    const error = await mysql2Client('mysql://root:secret@db:3306/shop')
      .query('SELECT 1', [])
      .catch((thrown: unknown) => thrown);

    expect(error).toMatchObject({ message: expect.stringContaining('?allowPublicKeyRetrieval=true'), cause: refusal });
    expect((error as Error).message).not.toContain('secret');
  });

  it('leaves any other failure as mysql2 gives it', async () => {
    server.refusal = Object.assign(new Error('Access denied'), { code: 'ER_ACCESS_DENIED_ERROR' });

    await expect(mysql2Client('mysql://root:secret@db:3306/shop').query('SELECT 1', [])).rejects.toBe(server.refusal);
  });
});
