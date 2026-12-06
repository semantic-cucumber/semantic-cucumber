import { afterEach, describe, expect, it, vi } from 'vitest';
import { redisClient } from '../../src/cache/redis-client';

const server = vi.hoisted(() => ({
  opened: [] as Array<Record<string, unknown>>,
  calls: [] as Array<[string, ...unknown[]]>,
  failNextConnect: false,
  hasClose: true,
  errorListeners: [] as Array<(error: Error) => void>,
}));

vi.mock('../../src/drivers/interop', () => ({
  loadOptional: async () => ({
    createClient(options: Record<string, unknown>) {
      server.opened.push(options);
      const record =
        (name: string, reply: unknown = 'OK') =>
        async (...args: unknown[]) => {
          server.calls.push([name, ...args]);
          return reply;
        };
      return {
        async connect() {
          if (server.failNextConnect) {
            server.failNextConnect = false;
            throw new Error('ECONNREFUSED');
          }
        },
        scan: record('scan', { cursor: 0, keys: ['k:1'] }),
        type: record('type', 'hash'),
        get: record('get', 'v'),
        hGetAll: record('hGetAll', Object.assign(Object.create(null) as object, { tokens: '4' })),
        lRange: record('lRange', []),
        sMembers: record('sMembers', []),
        zRange: record('zRange', []),
        set: record('set'),
        hSet: record('hSet'),
        pExpire: record('pExpire'),
        del: record('del'),
        quit: record('quit'),
        on: (_event: string, listener: (error: Error) => void) => void server.errorListeners.push(listener),
        ...(server.hasClose ? { close: record('close') } : {}),
      };
    },
  }),
}));

afterEach(() => {
  server.opened.length = 0;
  server.calls.length = 0;
  server.failNextConnect = false;
  server.hasClose = true;
  server.errorListeners.length = 0;
});

const config = 'redis://redis:6379';

describe('redisClient — node-redis behind the port', () => {
  it('connects only on the first operation, and once', async () => {
    const client = redisClient(config);
    expect(server.opened).toHaveLength(0);

    await client.get('a');
    await client.get('b');

    expect(server.opened).toEqual([{ url: 'redis://redis:6379' }]);
  });

  it('returns a SCAN cursor as a string, whatever the client version', async () => {
    const page = await redisClient(config).scan('0', 'k:*');

    expect(page).toEqual({ cursor: '0', keys: ['k:1'] });
    expect(server.calls[0]).toEqual(['scan', '0', { MATCH: 'k:*', COUNT: 100 }]);
  });

  it('returns a hash as a plain object', async () => {
    const hash = await redisClient(config).hGetAll('k');

    expect(Object.getPrototypeOf(hash)).toBe(Object.prototype);
    expect(hash).toEqual({ tokens: '4' });
  });

  it('reads lists and sorted sets whole', async () => {
    const client = redisClient(config);

    await client.lRange('l');
    await client.zRange('z');

    expect(server.calls).toEqual([
      ['lRange', 'l', 0, -1],
      ['zRange', 'z', 0, -1],
    ]);
  });

  it('sends no DEL without a key', async () => {
    await redisClient(config).del([]);

    expect(server.calls).toEqual([]);
  });

  it('retries the connection after a failure, instead of replaying the error', async () => {
    const client = redisClient(config);
    server.failNextConnect = true;

    await expect(client.get('a')).rejects.toThrow('ECONNREFUSED');
    await expect(client.get('a')).resolves.toBe('v');
  });

  it('closes with close() when the client offers it, with quit() otherwise', async () => {
    const recent = redisClient(config);
    await recent.get('a');
    await recent.close();

    server.hasClose = false;
    const older = redisClient(config);
    await older.get('a');
    await older.close();

    expect(server.calls.map(([name]) => name).filter((name) => name === 'close' || name === 'quit')).toEqual([
      'close',
      'quit',
    ]);
  });

  // The run tears its stack down while the client is still open: the lost server must not end the process.
  it('listens to the errors of a lost server, which would otherwise end the process', async () => {
    await redisClient(config).get('a');

    expect(server.errorListeners).toHaveLength(1);
    expect(() => server.errorListeners[0]!(new Error('Socket closed unexpectedly'))).not.toThrow();
  });

  it('loads nothing to close a never used client', async () => {
    await redisClient(config).close();

    expect(server.opened).toHaveLength(0);
  });
});
