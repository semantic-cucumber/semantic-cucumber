import type { CacheEngine } from '../drivers/engines';
import { RedisDriver } from '../cache/redis.driver';
import { eventually, expectSame, type ContractCase } from './contract';

export interface CacheContractOptions {
  readonly engine: CacheEngine;
  /** A cache the contract may write to. */
  readonly url: string;
  /** The prefix of every key the cases write. Defaults to `contract:`. */
  readonly prefix?: string;
}

/**
 * What a cache engine must do for a `Systems.Cache` view to read the same on it as on Redis: keys
 * read by pattern with their value (a string, or exactly the fields of a hash), a pattern's delta,
 * keys prepared and deleted, and an expiry that counts as a removal.
 */
export function cacheEngineContract(options: CacheContractOptions): readonly ContractCase[] {
  const prefix = options.prefix ?? 'contract:';
  const pattern = `${prefix}*`;
  let opened: RedisDriver | null = null;
  const driver = (): RedisDriver => (opened ??= new RedisDriver(options.engine.client(options.url)));
  const empty = (): Promise<void> => driver().deleteAll(pattern);
  const keys = async (): Promise<string[]> => (await driver().entries(pattern)).map((entry) => entry.key);

  return [
    {
      name: 'reads the keys of a pattern with their value, a string or a hash',
      async run() {
        await empty();
        await driver().set(`${prefix}text`, 'hello');
        await driver().set(`${prefix}hash`, { tokens: '4', ts: '1' });
        await driver().set('outside:contract', 'ignored');
        expectSame(
          await driver().entries(pattern),
          [
            { key: `${prefix}hash`, value: { tokens: '4', ts: '1' } },
            { key: `${prefix}text`, value: 'hello' },
          ],
          'the entries of the pattern',
        );
        await driver().deleteAll('outside:contract');
      },
    },
    {
      name: 'prepares a hash with exactly the given fields, never merged with older ones',
      async run() {
        await empty();
        await driver().set(`${prefix}hash`, { tokens: '4', stale: 'x' });
        await driver().set(`${prefix}hash`, { tokens: '3' });
        const [entry] = await driver().entries(pattern);
        expectSame(entry?.value, { tokens: '3' }, 'the prepared hash');
      },
    },
    {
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
    },
    {
      name: 'lets a key prepared with a time to live expire',
      async run() {
        await empty();
        await driver().set(`${prefix}short`, '1', { ttlMs: 200 });
        await eventually(async () => expectSame(await keys(), [], 'the keys once the time to live has passed'), 3_000);
      },
    },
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
