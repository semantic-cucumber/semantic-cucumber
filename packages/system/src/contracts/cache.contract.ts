import type { Adapters } from '../adapters';
import type { CacheEngine } from '../drivers/engines';
import { CacheDriver } from '../cache/cache.driver';
import { eventually, expectSame, type ContractCase } from './contract';

export interface CacheContractOptionsShape {
  readonly engine: CacheEngine;
  /** A cache the contract may write to. */
  readonly url: string;
  /** The prefix of every key the cases write. Defaults to `contract:`. */
  readonly prefix?: string;
  /** `false` for a store without hashes, such as Memcached: no case writes one, and the one preparing a hash is left out.
   * Defaults to `true`. */
  readonly hashes?: boolean;
}

export type CacheContractOptions = Adapters.CacheContractOptions;

// Past the first page of the usual stores, which scan by 10, 50 or 100.
const LARGE_KEY_COUNT = 150;

export function cacheEngineContract(options: CacheContractOptions): readonly ContractCase[] {
  const prefix = options.prefix ?? 'contract:';
  const pattern = `${prefix}*`;
  let opened: CacheDriver | null = null;
  const driver = (): CacheDriver => (opened ??= CacheDriver.of(options.engine.client(options.url)));
  const empty = (): Promise<void> => driver().deleteAll(pattern);
  const keys = async (): Promise<string[]> => (await driver().entries(pattern)).map((entry) => entry.key);

  const supportsHashes = options.hashes ?? true;
  const store: ContractStore = { driver, prefix, pattern, empty, keys };

  return [
    readingCase(store, supportsHashes),
    ...(supportsHashes ? [preparedHashCase(store)] : []),
    middleStarCase(store),
    largeKeySetCase(store),
    observingCase(store),
    keptUntilExpiryCase(store),
    expiryCase(store),
    {
      name: 'closes its connection',
      async run() {
        await empty();
        await driver().close();
        opened = null;
      },
    },
  ];
}

interface ContractStore {
  readonly driver: () => CacheDriver;
  readonly prefix: string;
  readonly pattern: string;
  readonly empty: () => Promise<void>;
  readonly keys: () => Promise<string[]>;
}

function readingCase({ driver, prefix, pattern, empty }: ContractStore, supportsHashes: boolean): ContractCase {
  return {
    name: supportsHashes ? 'reads the keys of a pattern with their value, a string or a hash' : 'reads the keys of a pattern with their value, a string',
    async run() {
      await empty();
      await driver().set(`${prefix}text`, 'hello');
      if (supportsHashes) await driver().set(`${prefix}hash`, { tokens: '4', ts: '1' });
      await driver().set('outside:contract', 'ignored');
      const hash = supportsHashes ? [{ key: `${prefix}hash`, value: { tokens: '4', ts: '1' } }] : [];
      expectSame(await driver().entries(pattern), [...hash, { key: `${prefix}text`, value: 'hello' }], 'the entries of the pattern');
      await driver().deleteAll('outside:contract');
    },
  };
}

function preparedHashCase({ driver, prefix, pattern, empty }: ContractStore): ContractCase {
  return {
    name: 'prepares a hash with exactly the given fields, never merged with older ones',
    async run() {
      await empty();
      await driver().set(`${prefix}hash`, { tokens: '4', stale: 'x' });
      await driver().set(`${prefix}hash`, { tokens: '3' });
      const [entry] = await driver().entries(pattern);
      expectSame(entry?.value, { tokens: '3' }, 'the prepared hash');
    },
  };
}

function middleStarCase({ driver, prefix, empty }: ContractStore): ContractCase {
  return {
    name: 'reads only the keys a pattern selects, a star in its middle included',
    async run() {
      await empty();
      await driver().set(`${prefix}user:1:cart`, 'a');
      await driver().set(`${prefix}user:1:profile`, 'b');
      const found = (await driver().entries(`${prefix}user:*:cart`)).map((entry) => entry.key);
      expectSame(found, [`${prefix}user:1:cart`], 'the keys of a pattern with a star in its middle');
    },
  };
}

function largeKeySetCase({ driver, prefix, empty, keys }: ContractStore): ContractCase {
  return {
    name: 'reads every key of a large set',
    async run() {
      await empty();
      for (let rank = 0; rank < LARGE_KEY_COUNT; rank += 1) await driver().set(`${prefix}many:${rank}`, '1');
      expectSame(new Set(await keys()).size, LARGE_KEY_COUNT, 'the number of keys read');
      await empty();
    },
  };
}

function observingCase({ driver, prefix, pattern, empty }: ContractStore): ContractCase {
  return {
    name: 'observes what an act created, updated and removed under a pattern',
    async run() {
      await empty();
      await driver().set(`${prefix}kept`, '1');
      await driver().set(`${prefix}removed`, '1');
      const observed = driver().keys(pattern);
      const mark = await observed.mark();
      await driver().set(`${prefix}created`, '1');
      await driver().set(`${prefix}kept`, '2');
      await driver().deleteAll(`${prefix}removed`);
      const delta = await observed.since(mark);
      expectSame(delta.created.map((entry) => entry.key), [`${prefix}created`], 'the created keys');
      expectSame(delta.updated.map(({ after }) => [after.key, after.value]), [[`${prefix}kept`, '2']], 'the updated keys');
      expectSame(delta.removed.map((entry) => entry.key), [`${prefix}removed`], 'the removed keys');
    },
  };
}

function keptUntilExpiryCase({ driver, prefix, empty, keys }: ContractStore): ContractCase {
  return {
    name: 'keeps a key prepared with a time to live until it has passed',
    async run() {
      await empty();
      await driver().set(`${prefix}long`, '1', { ttlMs: 60_000 });
      expectSame(await keys(), [`${prefix}long`], 'the keys right after a time to live of a minute was set');
    },
  };
}

function expiryCase({ driver, prefix, empty, keys }: ContractStore): ContractCase {
  return {
    name: 'lets a key prepared with a time to live expire, a longer one kept',
    async run() {
      await empty();
      await driver().set(`${prefix}long`, '1', { ttlMs: 60_000 });
      await driver().set(`${prefix}short`, '1', { ttlMs: 200 });
      await eventually(async () => expectSame(await keys(), [`${prefix}long`], 'the keys once the short time to live has passed'), 3_000);
    },
  };
}
