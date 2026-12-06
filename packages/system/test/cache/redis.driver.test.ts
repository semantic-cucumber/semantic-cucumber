import { describe, expect, it } from 'vitest';
import { RedisDriver } from '../../src/cache/redis.driver';
import type { RedisClient } from '../../src/cache/redis-client';

type Stored =
  | { type: 'string'; value: string }
  | { type: 'hash'; value: Record<string, string> }
  | { type: 'list' | 'set' | 'zset'; value: string[] }
  | { type: 'stream'; value: null };

/**
 * An in-memory Redis behind the port. SCAN answers two keys per page and repeats the last key of
 * a page on the next one, as a real server may, so the driver's pagination is exercised.
 */
function fakeRedis(initial: Record<string, Stored> = {}) {
  const store = new Map<string, Stored>(Object.entries(initial));
  const expirations = new Map<string, number>();
  const glob = (pattern: string) => new RegExp(`^${pattern.split('*').map(escape).join('.*')}$`);
  const escape = (part: string) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

  const client: RedisClient = {
    async scan(cursor, pattern) {
      const matching = [...store.keys()].filter((key) => glob(pattern).test(key)).sort();
      const start = Number(cursor);
      const end = start + 2;
      const keys = matching.slice(Math.max(0, start - 1), end);
      return { cursor: end >= matching.length ? '0' : String(end), keys };
    },
    type: async (key) => store.get(key)?.type ?? 'none',
    get: async (key) => (store.get(key)?.value as string | undefined) ?? null,
    hGetAll: async (key) => ({ ...(store.get(key)?.value as Record<string, string>) }),
    lRange: async (key) => [...(store.get(key)?.value as string[])],
    sMembers: async (key) => [...(store.get(key)?.value as string[])],
    zRange: async (key) => [...(store.get(key)?.value as string[])],
    async set(key, value) {
      store.set(key, { type: 'string', value });
    },
    async hSet(key, fields) {
      const current = store.get(key);
      const merged = current?.type === 'hash' ? { ...current.value, ...fields } : { ...fields };
      store.set(key, { type: 'hash', value: merged });
    },
    async pExpire(key, milliseconds) {
      expirations.set(key, milliseconds);
    },
    async del(keys) {
      for (const key of keys) store.delete(key);
    },
    async close() {},
  };

  return { client, store, expirations };
}

describe('RedisDriver — reading the keys of a pattern', () => {
  it('reads each value according to the type of its key', async () => {
    const { client } = fakeRedis({
      'k:string': { type: 'string', value: 'v' },
      'k:hash': { type: 'hash', value: { tokens: '4', ts: '1' } },
      'k:list': { type: 'list', value: ['b', 'a'] },
      'k:set': { type: 'set', value: ['b', 'a'] },
      'k:zset': { type: 'zset', value: ['low', 'high'] },
    });

    const entries = await new RedisDriver(client).entries('k:*');

    expect(entries).toEqual([
      { key: 'k:hash', value: { tokens: '4', ts: '1' } },
      { key: 'k:list', value: ['b', 'a'] },
      { key: 'k:set', value: ['a', 'b'] },
      { key: 'k:string', value: 'v' },
      { key: 'k:zset', value: ['low', 'high'] },
    ]);
  });

  it('walks the SCAN to the end, without duplicates', async () => {
    const initial: Record<string, Stored> = {};
    for (let index = 0; index < 7; index++) initial[`k:${index}`] = { type: 'string', value: String(index) };
    const { client } = fakeRedis(initial);

    const keys = (await new RedisDriver(client).entries('k:*')).map((entry) => entry.key);

    expect(keys).toEqual(['k:0', 'k:1', 'k:2', 'k:3', 'k:4', 'k:5', 'k:6']);
  });

  it('ignores a key that expired between the SCAN and its read', async () => {
    const { client, store } = fakeRedis({ 'k:gone': { type: 'string', value: 'v' } });
    const type = client.type;
    client.type = async (key) => {
      store.delete(key);
      return type(key);
    };

    expect(await new RedisDriver(client).entries('k:*')).toEqual([]);
  });

  it('refuses a type it cannot read, saying how to get out of it', async () => {
    const { client } = fakeRedis({ 'k:stream': { type: 'stream', value: null } });

    await expect(new RedisDriver(client).entries('k:*')).rejects.toThrow(/type "stream".*Narrow the key pattern/);
  });

  it('refuses an empty pattern', () => {
    const { client } = fakeRedis();

    expect(() => new RedisDriver(client).keys(' ')).toThrow(/key pattern cannot be empty/);
  });
});

describe('RedisDriver — the delta of a key pattern', () => {
  it('sees a created, an updated and a removed key, the key being the identity', async () => {
    const { client, store } = fakeRedis({
      'k:kept': { type: 'hash', value: { tokens: '5' } },
      'k:dropped': { type: 'string', value: 'x' },
    });
    const slice = new RedisDriver(client).keys('k:*');
    const mark = await slice.mark();

    store.set('k:kept', { type: 'hash', value: { tokens: '4' } });
    store.delete('k:dropped');
    store.set('k:new', { type: 'string', value: 'y' });

    expect(await slice.since(mark)).toEqual({
      created: [{ key: 'k:new', value: 'y' }],
      updated: [{ before: { key: 'k:kept', value: { tokens: '5' } }, after: { key: 'k:kept', value: { tokens: '4' } } }],
      removed: [{ key: 'k:dropped', value: 'x' }],
    });
  });

  it('is named after its pattern', () => {
    expect(new RedisDriver(fakeRedis().client).keys('cart:*').name).toBe('redis:cart:*');
  });
});

describe('RedisDriver — the fingerprint of a key slice', () => {
  const fingerprintOf = (slice: { fingerprint?: () => Promise<string> }) => slice.fingerprint!();

  it('leads with the number of keys, as the sentinels read it', async () => {
    const { client } = fakeRedis({ 'notified:a': { type: 'string', value: '1' }, 'notified:b': { type: 'string', value: '1' } });

    expect(await fingerprintOf(new RedisDriver(client).keys('notified:*'))).toMatch(/^2:[0-9a-f]{40}$/);
  });

  it('changes when a key is written, and when a value changes', async () => {
    const { client, store } = fakeRedis({ 'notified:a': { type: 'string', value: '1' } });
    const slice = new RedisDriver(client).keys('notified:*');
    const before = await fingerprintOf(slice);

    store.set('notified:b', { type: 'string', value: '1' });
    const added = await fingerprintOf(slice);
    store.set('notified:a', { type: 'string', value: '2' });
    const changed = await fingerprintOf(slice);

    expect(new Set([before, added, changed]).size).toBe(3);
  });

  it('stays the same when nothing moved, and ignores keys outside the pattern', async () => {
    const { client, store } = fakeRedis({ 'notified:a': { type: 'string', value: '1' } });
    const slice = new RedisDriver(client).keys('notified:*');
    const before = await fingerprintOf(slice);

    store.set('cart:x', { type: 'string', value: '9' });

    expect(await fingerprintOf(slice)).toBe(before);
  });
});

describe('RedisDriver — preparing a scenario', () => {
  it('writes a string', async () => {
    const { client, store } = fakeRedis();

    await new RedisDriver(client).set('k:s', 'v');

    expect(store.get('k:s')).toEqual({ type: 'string', value: 'v' });
  });

  it('writes an object as exactly that hash, keeping no old fields', async () => {
    const { client, store } = fakeRedis({ 'k:h': { type: 'hash', value: { stale: '1', tokens: '5' } } });

    await new RedisDriver(client).set('k:h', { tokens: '0', ts: '42' });

    expect(store.get('k:h')).toEqual({ type: 'hash', value: { tokens: '0', ts: '42' } });
  });

  it('sets a time to live when asked, and only then', async () => {
    const { client, expirations } = fakeRedis();
    const driver = new RedisDriver(client);

    await driver.set('k:ttl', 'v', { ttlMs: 3_600_000 });
    await driver.set('k:forever', 'v');

    expect([...expirations]).toEqual([['k:ttl', 3_600_000]]);
  });

  it('deletes the keys of a pattern, and only those', async () => {
    const { client, store } = fakeRedis({
      'cart:a': { type: 'string', value: '1' },
      'cart:b': { type: 'string', value: '2' },
      'session:a': { type: 'string', value: '3' },
    });

    await new RedisDriver(client).deleteAll('cart:*');

    expect([...store.keys()]).toEqual(['session:a']);
  });
});
