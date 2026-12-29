import { afterEach, describe, expect, it } from 'vitest';
import { back, cacheKeys } from '../../src';
import { CacheSystem } from '../../src/cache/cache';
import { CacheDriver } from '../../src/cache/cache.driver';
import { StateObservable, useDrivers } from '../../src/internal';
import { cacheDriver, forgetDrivers } from '../../src/internal';
import type { KeyEntry } from '../../src';
import type { KeySource } from '../../src/cache/cache';

afterEach(() => forgetDrivers());

/** A key source whose entries the test changes between mark and since. */
function memorySource(entries: KeyEntry<unknown>[]) {
  const asked: string[] = [];
  const source: KeySource = {
    keys<V>(pattern: string) {
      asked.push(pattern);
      return new (class extends StateObservable<KeyEntry<V>> {
        readonly name = `redis:${pattern}`;
        protected rows = async () => entries.map((entry) => ({ ...entry })) as KeyEntry<V>[];
        protected override identity = (entry: KeyEntry<V>) => entry.key;
      })();
    },
  };
  return { source, asked, entries };
}

/** Injects the memory source as the default cache, as the infra would inject Redis. */
function injected(entries: KeyEntry<unknown>[]) {
  const memory = memorySource(entries);
  useDrivers({ cache: { default: memory.source as unknown as CacheDriver } });
  return memory;
}

describe('a declared key pattern', () => {
  it('always offers created, updated and removed, the key being the identity', async () => {
    const memory = injected([{ key: 'cart:alice:mug', value: { quantity: '5' } }]);
    const view = CacheSystem.create({ name: 'cart', keys: { lines: cacheKeys<{ quantity: string }>('cart:*') } });
    const mark = await view.keys.lines.updated.mark();

    memory.entries[0] = { key: 'cart:alice:mug', value: { quantity: '4' } };

    expect(await view.keys.lines.updated.since(mark)).toEqual([
      { before: { key: 'cart:alice:mug', value: { quantity: '5' } }, after: { key: 'cart:alice:mug', value: { quantity: '4' } } },
    ]);
    expect(Object.keys(view.keys.lines)).toEqual(expect.arrayContaining(['created', 'updated', 'removed']));
  });

  it('is named after the system and the declaration key, and so are its facets', () => {
    const view = CacheSystem.create({ name: 'cart', keys: { lines: cacheKeys('cart:*') } });

    expect(view.keys.lines.name).toBe('cart.lines');
    expect(view.keys.lines.created.name).toBe('cart.lines.created');
    expect(view.keys.lines.leaves.map((leaf) => leaf.name)).toEqual([
      'cart.lines.created',
      'cart.lines.removed',
      'cart.lines.updated',
    ]);
  });

  it('returns the delta of the whole by facet', async () => {
    const memory = injected([]);
    const view = CacheSystem.create({ name: 'cart', keys: { lines: cacheKeys('cart:*') } });
    const mark = await view.keys.lines.mark();

    memory.entries.push({ key: 'cart:alice:mug', value: 'x' });

    expect(await view.keys.lines.since(mark)).toEqual({
      byLeaf: {
        'cart.lines.created': [{ key: 'cart:alice:mug', value: 'x' }],
        'cart.lines.removed': [],
        'cart.lines.updated': [],
      },
    });
  });

  it('does not read the source at declaration', () => {
    const memory = injected([]);

    CacheSystem.create({ name: 'cart', keys: { lines: cacheKeys('cart:*') } });

    expect(memory.asked).toEqual([]);
  });

  it('reads the cache instance it names', async () => {
    const memory = memorySource([]);
    useDrivers({ cache: { sessions: memory.source as unknown as CacheDriver } });

    await CacheSystem.create({ name: 'cache:sessions', cache: 'sessions', keys: { all: cacheKeys('session:*') } }).keys.all.mark();

    expect(memory.asked).toEqual(['session:*']);
  });
});

class CartCache extends CacheSystem.with({ name: 'cart', keys: { lines: cacheKeys('cart:*') } }) {}

describe('CacheSystem — a declared Redis cache', () => {
  it('builds without an injected driver: the driver is resolved only on use', () => {
    expect(() => CartCache.create()).not.toThrow();
  });

  it('says how to wire Redis when a read arrives without a driver', async () => {
    await expect((async () => CartCache.create().keys.lines.mark())()).rejects.toThrow(
      /No cache \(the default one\) in the infra, needed by the view "cart".*back\(\)\.withCache\(\{ url/,
    );
  });

  it('stays in the cache family', () => {
    expect(CartCache.create().family).toBe('cache');
  });

  it('may declare no key pattern, for a view that only resets its cache', () => {
    class ServiceCache extends CacheSystem.with({ name: 'cache:service', keys: {} }) {
      reset(): Promise<void> {
        return this.driver.deleteAll('*');
      }
    }

    expect(ServiceCache.create().name).toBe('cache:service');
  });
});

describe('back().withCache', () => {
  it('registers the redis driver, which the system finds by family', () => {
    back().withCache({ url: 'redis://localhost:6379' }).activate();

    expect(cacheDriver()).toBeInstanceOf(CacheDriver);
  });
});
