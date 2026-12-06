import { loadOptional } from '../drivers/interop';

/** One page of a `SCAN`: the cursor to resume from (`'0'` once done) and the keys found. */
export interface ScanPage {
  readonly cursor: string;
  readonly keys: readonly string[];
}

/**
 * The Redis port: what an observation and a scenario setup need, nothing more.
 *
 * Narrow on purpose — it keeps the driver testable without a server, and lets a project plug
 * another client than node-redis behind it.
 */
export interface RedisClient {
  scan(cursor: string, pattern: string): Promise<ScanPage>;
  type(key: string): Promise<string>;
  get(key: string): Promise<string | null>;
  hGetAll(key: string): Promise<Record<string, string>>;
  lRange(key: string): Promise<string[]>;
  sMembers(key: string): Promise<string[]>;
  zRange(key: string): Promise<string[]>;
  set(key: string, value: string): Promise<void>;
  hSet(key: string, fields: Readonly<Record<string, string>>): Promise<void>;
  pExpire(key: string, milliseconds: number): Promise<void>;
  del(keys: readonly string[]): Promise<void>;
  close(): Promise<void>;
}

/**
 * The node-redis client behind the port.
 *
 * `redis` is not a dependency of the library: loaded on first use, so a project that does not
 * observe Redis does not install it. The connection is lazy, like `mysql2Client`.
 */
export function redisClient(url: string): RedisClient {
  let connection: Promise<NodeRedisConnection> | null = null;
  const connect = (): Promise<NodeRedisConnection> =>
    (connection ??= openConnection(url).catch((error: unknown) => {
      // A failed connection must not be cached: the next read retries instead of replaying the error.
      connection = null;
      throw error;
    }));

  return {
    async scan(cursor, pattern) {
      const reply = await (await connect()).scan(cursor, { MATCH: pattern, COUNT: 100 });
      // node-redis 4 answers a numeric cursor, 5 a string one.
      return { cursor: String(reply.cursor), keys: reply.keys };
    },
    type: async (key) => (await connect()).type(key),
    get: async (key) => (await connect()).get(key),
    // node-redis 5 answers a null-prototype object; a plain one compares and serialises as expected.
    hGetAll: async (key) => ({ ...(await (await connect()).hGetAll(key)) }),
    lRange: async (key) => (await connect()).lRange(key, 0, -1),
    sMembers: async (key) => (await connect()).sMembers(key),
    zRange: async (key) => (await connect()).zRange(key, 0, -1),
    async set(key, value) {
      await (await connect()).set(key, value);
    },
    async hSet(key, fields) {
      await (await connect()).hSet(key, { ...fields });
    },
    async pExpire(key, milliseconds) {
      await (await connect()).pExpire(key, milliseconds);
    },
    async del(keys) {
      if (keys.length > 0) await (await connect()).del([...keys]);
    },
    async close() {
      if (connection === null) return;
      const open = await connection;
      connection = null;
      await (open.close?.() ?? open.quit());
    },
  };
}

/** What the library uses of node-redis, described without depending on it. */
interface NodeRedisConnection {
  connect(): Promise<unknown>;
  scan(cursor: string, options: { MATCH: string; COUNT: number }): Promise<{ cursor: string | number; keys: string[] }>;
  type(key: string): Promise<string>;
  get(key: string): Promise<string | null>;
  hGetAll(key: string): Promise<Record<string, string>>;
  lRange(key: string, start: number, stop: number): Promise<string[]>;
  sMembers(key: string): Promise<string[]>;
  zRange(key: string, start: number, stop: number): Promise<string[]>;
  set(key: string, value: string): Promise<unknown>;
  hSet(key: string, fields: Record<string, string>): Promise<unknown>;
  pExpire(key: string, milliseconds: number): Promise<unknown>;
  del(keys: string[]): Promise<unknown>;
  close?(): Promise<unknown>;
  quit(): Promise<unknown>;
  on(event: 'error', listener: (error: Error) => void): unknown;
}

interface NodeRedisModule {
  createClient(options: { url: string }): NodeRedisConnection;
}

async function openConnection(url: string): Promise<NodeRedisConnection> {
  const redis = await loadOptional<NodeRedisModule>('redis', 'createClient', 'npm i -D redis');
  const client = redis.createClient({ url });
  // A server that goes away emits 'error' while node-redis reconnects; unheard, it ends the process.
  client.on('error', () => undefined);
  await client.connect();
  return client;
}
