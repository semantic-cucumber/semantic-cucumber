import { createHash } from 'node:crypto';

import type { CacheClient } from './redis-client';
import { StateObservable } from '../core/state';

/** A cache value, read according to the key's type: a string, a hash, or the members of a collection. */
export type CacheValue = string | Readonly<Record<string, string>> | readonly string[];

/** A key and its value: the row of a key pattern, identified by its key. */
export interface KeyEntry<V = CacheValue> {
  readonly key: string;
  readonly value: V;
}

/** How a key is written to prepare a scenario. */
export interface SetOptions {
  readonly ttlMs?: number;
}

/**
 * Access to a cache, and what observable slices are built from: a key pattern read as a state.
 *
 * The pendant of `SqlDriver` for a key-value store: read a slice, write and delete to prepare a
 * scenario. A cache view composes it the same way a database view composes its driver.
 */
export class CacheDriver {
  /** @internal */
  static of(client: CacheClient): CacheDriver {
    return new CacheDriver(client);
  }

  private constructor(private readonly client: CacheClient) {}

  /** The keys matching a pattern, with their value, sorted by key. */
  async entries<V = CacheValue>(pattern: string): Promise<KeyEntry<V>[]> {
    const keys = await this.keysMatching(pattern);
    const entries: KeyEntry<V>[] = [];
    for (const key of keys) {
      const value = await this.valueOf(key);
      // `undefined` when the key expired between the scan and the read: it is no longer there.
      if (value !== undefined) entries.push({ key, value: value as V });
    }
    return entries;
  }

  /** The observable slice a key pattern is. The key is the identity, so a changed value is an update. */
  keys<V = CacheValue>(pattern: string): StateObservable<KeyEntry<V>> {
    requirePattern(pattern);
    return new KeyPatternObservable<V>(`redis:${pattern}`, () => this.entries<V>(pattern));
  }

  /** Writes a key to prepare a scenario: a string with `SET`, an object as exactly that hash. */
  async set(key: string, value: string | Readonly<Record<string, string>>, options: SetOptions = {}): Promise<void> {
    if (typeof value === 'string') {
      await this.client.set(key, value);
    } else {
      // Deleted first: a hash merges fields, and the prepared key must hold these fields only.
      await this.client.del([key]);
      await this.client.hSet(key, value);
    }
    if (options.ttlMs !== undefined) await this.client.pExpire(key, options.ttlMs);
  }

  /** Deletes the keys matching a pattern, to prepare a scenario — never to observe one. */
  async deleteAll(pattern: string): Promise<void> {
    await this.client.del(await this.keysMatching(pattern));
  }

  /** @internal */
  close(): Promise<void> {
    return this.client.close();
  }

  private async keysMatching(pattern: string): Promise<string[]> {
    requirePattern(pattern);
    const found = new Set<string>();
    let cursor = '0';
    do {
      const page = await this.client.scan(cursor, pattern);
      // SCAN may return a key twice across pages.
      for (const key of page.keys) found.add(key);
      cursor = page.cursor;
    } while (cursor !== '0');
    return [...found].sort();
  }

  private async valueOf(key: string): Promise<CacheValue | undefined> {
    const type = await this.client.type(key);
    switch (type) {
      case 'string':
        return (await this.client.get(key)) ?? undefined;
      case 'hash':
        return this.client.hGetAll(key);
      case 'list':
        return this.client.lRange(key);
      case 'set':
        return (await this.client.sMembers(key)).sort();
      case 'zset':
        return this.client.zRange(key);
      case 'none':
        return undefined;
      default:
        throw new Error(
          `Cache key "${key}" is of type "${type}", which the library does not read. ` +
            'Narrow the key pattern to the keys you observe.',
        );
    }
  }
}

function requirePattern(pattern: string): void {
  if (pattern.trim() === '') {
    throw new Error('A cache key pattern cannot be empty: name the keys you observe, e.g. "stock-alert:*".');
  }
}

class KeyPatternObservable<V> extends StateObservable<KeyEntry<V>> {
  constructor(
    readonly name: string,
    private readonly read: () => Promise<KeyEntry<V>[]>,
  ) {
    super();
    // A slice of keys is watched for untested writes like a table. Not as cheap as a SQL hash,
    // the keys and values being read through SCAN; the watch-cost notice names a slice that grows.
    this.fingerprint = async () => fingerprintOfEntries(await this.read());
  }

  protected rows(): Promise<readonly KeyEntry<V>[]> {
    return this.read();
  }

  protected override identity(entry: KeyEntry<V>): string {
    return entry.key;
  }
}

/** `count:hash`, the sentinel format the observation reads the count from. */
function fingerprintOfEntries(entries: readonly KeyEntry<unknown>[]): string {
  return `${entries.length}:${createHash('sha1').update(JSON.stringify(entries)).digest('hex')}`;
}
