import type { BusBacklog } from '../src/bus/clients/message-bus-client';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { busEngineContract } from '../src/contracts/bus.contract';
import { cacheEngineContract } from '../src/contracts/cache.contract';
import { documentEngineContract } from '../src/contracts/document.contract';
import { sqlEngineContract } from '../src/contracts/sql.contract';
import { eventually, expectSame, expectThat, type ContractCase } from '../src/contracts/contract';
import type { CacheClient } from '../src/cache/redis-client';
import type { Document, DocumentClient } from '../src/document/document-client';
import { type SqlEngine } from '../src/drivers/engines';
import { Adapters } from '../src/adapters';
import type { Row, SqlClient, SqlValue } from '../src/sql/clients/sql-client';
import type { SqlDialect } from '../src/sql/clients/sql-dialect';
import { mysqlDialect } from '../src/sql/clients/sql-dialect';
import type { Where } from '../src/sql/where';

// Through require: Vite does not know node:sqlite as a built-in yet, and would look for a package.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

/** Plays every case in order, as a runner would, and gives the first failure. */
async function firstFailure(cases: readonly ContractCase[]): Promise<{ name: string; message: string } | undefined> {
  for (const check of cases) {
    try {
      await check.run();
    } catch (error) {
      return { name: check.name, message: (error as Error).message };
    }
  }
  return undefined;
}

/** SQLite in memory: one connection per database, kept for the whole contract. */
function sqliteEngine(dialect: Partial<SqlDialect> = {}): SqlEngine {
  const databases = new Map<string, InstanceType<typeof DatabaseSync>>();
  const client = (url: string): SqlClient => {
    let database = databases.get(url);
    if (database === undefined) {
      database = new DatabaseSync(':memory:');
      database.exec('CREATE TABLE contract_rows (id INTEGER PRIMARY KEY, label TEXT, payload TEXT, moment DATETIME)');
      databases.set(url, database);
    }
    const open = database;
    return {
      query: async (sql: string, params: readonly SqlValue[]): Promise<Row[]> => {
        const statement = open.prepare(sql);
        if (/^\s*select/i.test(sql)) return statement.all(...(params as never[])) as Row[];
        statement.run(...(params as never[]));
        return [];
      },
      close: async () => undefined,
    };
  };
  return Adapters.sqlEngine({
    name: 'sqlite',
    schemes: ['sqlite'],
    dialect: {
      ...mysqlDialect,
      engine: 'sqlite',
      quoteIdentifier: (identifier) => `"${identifier}"`,
      jsonText: (column, path) => `json_extract(${column}, '$.${path.join('.')}')`,
      catalog: undefined,
      fingerprint: undefined,
      // SQLite has no date type, and node:sqlite binds no Date.
      parameter: (value) => (value instanceof Date ? value.toISOString() : mysqlDialect.parameter(value)),
      ...dialect,
    },
    client,
  });
}

interface StoreFaults {
  /** What the service writes is read only after the engine wrote too, as an index refreshed by its writer alone. */
  readonly searchableLater?: boolean;
  readonly pageSize?: number;
  /** The same first page, repeated as far as there are documents. */
  readonly repeatsFirstPage?: number;
  readonly filteredPageSize?: number;
  readonly filteredReadsCached?: boolean;
  readonly newIdAtEveryRead?: boolean;
  readonly fingerprint?: boolean;
  /** What the fingerprint sees of a document. */
  readonly fingerprinted?: (document: Document) => unknown;
  readonly constantFingerprintOfAFilter?: boolean;
}

/** Documents in memory, filtered by path, with the way a service writes into them. */
function memoryDocumentStore(faults: StoreFaults = {}) {
  const collections = new Map<string, Document[]>();
  const searchable = new Map<string, Document[]>();
  const cached = new Map<string, Document[]>();
  let reads = 0;
  const valueAt = (document: Document, path: string): unknown =>
    path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], document);
  const matches = (document: Document, where: Where) => Object.entries(where).every(([path, value]) => valueAt(document, path) === value);
  const of = (name: string) => collections.get(name) ?? collections.set(name, []).get(name)!;
  const refresh = (name: string) => {
    searchable.set(name, structuredClone(of(name)));
    cached.clear();
  };
  const held = (name: string, where: Where) => ((faults.searchableLater === true ? searchable.get(name) : of(name)) ?? []).filter((document) => matches(document, where));
  const paged = (documents: Document[]) => {
    const size = faults.repeatsFirstPage;
    return size === undefined ? documents.slice(0, faults.pageSize) : documents.map((_document, rank) => documents[rank % size]!);
  };
  const read = (name: string, where: Where): Document[] => {
    if (faults.filteredPageSize !== undefined && Object.keys(where).length > 0) return held(name, where).slice(0, faults.filteredPageSize);
    if (faults.filteredReadsCached !== true || Object.keys(where).length === 0) return paged(held(name, where));
    const key = `${name} ${JSON.stringify(where)}`;
    return cached.get(key) ?? cached.set(key, structuredClone(paged(held(name, where)))).get(key)!;
  };
  const fingerprinted = faults.fingerprinted ?? ((document: Document) => document);
  const fingerprintOf = (name: string, where: Where) =>
    faults.constantFingerprintOfAFilter === true && Object.keys(where).length > 0 ? '1:constant' : `${read(name, where).length}:${JSON.stringify(read(name, where).map(fingerprinted))}`;

  const client: DocumentClient = {
    engine: 'memory',
    find: async (name, where) => structuredClone(read(name, where)).map((document) => (faults.newIdAtEveryRead === true ? { ...document, _id: (reads += 1) } : document)),
    insert: async (name, document) => {
      of(name).push(structuredClone(document));
      refresh(name);
    },
    deleteAll: async (name, where) => {
      collections.set(name, of(name).filter((document) => !matches(document, where)));
      refresh(name);
    },
    ...(faults.fingerprint === true || faults.fingerprinted !== undefined || faults.constantFingerprintOfAFilter === true
      ? { fingerprint: async (name: string, where: Where) => fingerprintOf(name, where) }
      : {}),
    close: async () => undefined,
  };
  const writeAsService = async (name: string, document: Document) => {
    collections.set(name, [...of(name).filter((other) => other['docId'] !== document['docId']), structuredClone(document)]);
  };
  return { engine: Adapters.documentEngine({ name: 'memory', schemes: ['memory'], client: () => client }), writeAsService };
}

describe('sqlEngineContract', () => {
  it('passes on an engine that does what the port asks', async () => {
    expect(await firstFailure(sqlEngineContract({ engine: sqliteEngine(), url: 'sqlite://ok' }))).toBeUndefined();
  });

  it('plays the fingerprint cases only for a dialect that declares a fingerprint', () => {
    const names = (engine: SqlEngine) => sqlEngineContract({ engine, url: 'sqlite://names' }).map((check) => check.name);
    const counting = sqliteEngine({
      catalog: { columnsOf: (_, table) => ({ sql: 'SELECT name AS column_name FROM pragma_table_info(?)', params: [table] }) },
      fingerprint: { select: () => 'COUNT(*) AS n, 0 AS h' },
    });

    expect(names(sqliteEngine()).some((name) => name.startsWith('fingerprints'))).toBe(false);
    expect(names(counting).filter((name) => name.startsWith('fingerprints'))).toHaveLength(3);
  });

  it('holds an engine without a hash to the primary key its catalog names: it reads updates as updates all the same', async () => {
    const keyed = sqliteEngine({
      catalog: { primaryKeyOf: (_, table) => ({ sql: 'SELECT name AS column_name FROM pragma_table_info(?) WHERE pk > 0 ORDER BY pk', params: [table] }) },
    });
    const checks = sqlEngineContract({ engine: keyed, url: 'sqlite://keyed' });

    expect(checks.map((check) => check.name)).toContain('names the primary key of a table, which tells an updated row from a new one');
    expect(await firstFailure(checks)).toBeUndefined();
  });

  // A count alone misses an update: the contract says so, at the case that proves it.
  it('fails an engine whose fingerprint does not see an update, naming why', async () => {
    const counting = sqliteEngine({
      catalog: { columnsOf: (_, table) => ({ sql: 'SELECT name AS column_name FROM pragma_table_info(?)', params: [table] }) },
      fingerprint: { select: () => 'COUNT(*) AS n, 0 AS h' },
    });

    expect(await firstFailure(sqlEngineContract({ engine: counting, url: 'sqlite://counting' }))).toEqual({
      name: 'fingerprints a table: stable at rest, moved by an insert, an update and a delete',
      message: 'An update left the fingerprint unchanged: a count alone cannot see it.',
    });
  });

  it('fails an engine that writes a date at the local time of the process, and leaves the zone as it found it', async () => {
    const local = (date: Date): string => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:00:00`;
    const localTime = sqliteEngine({ parameter: (value) => (value instanceof Date ? local(value) : mysqlDialect.parameter(value)) });
    const zoneBefore = process.env['TZ'];

    expect(await firstFailure(sqlEngineContract({ engine: localTime, url: 'sqlite://local-time' }))).toMatchObject({
      name: 'reads and writes a date and time without time zone as the same instant, whatever the zone of the process',
      message: expect.stringMatching(/the instants read in UTC, then in New York: expected .*, got \[\["2026-03-01T10:00:00.000Z","2026-03-01T05:00:00.000Z"\]/),
    });
    expect(process.env['TZ']).toBe(zoneBefore);
  });

  it('fails, with its reason, an engine that reads no instant back', async () => {
    const forgetful = sqliteEngine({ parameter: (value) => (value instanceof Date ? null : mysqlDialect.parameter(value)) });

    expect(await firstFailure(sqlEngineContract({ engine: forgetful, url: 'sqlite://forgetful' }))).toMatchObject({
      message: expect.stringMatching(/the instants read in UTC, then in New York: expected .*"no instant"/),
    });
  });

  it('fails an engine that reads rows as instances of a class, which a check could not verify one by one', async () => {
    class LoanEntity {}
    const plain = sqliteEngine();
    const entities = Adapters.sqlEngine({
      name: 'entities',
      schemes: ['entities'],
      dialect: plain.dialect,
      client: (url) => {
        const client = plain.client(url);
        return { ...client, query: async (sql, params) => (await client.query(sql, params)).map((row) => Object.assign(new LoanEntity(), row)) };
      },
    });

    expect(await firstFailure(sqlEngineContract({ engine: entities, url: 'sqlite://entities' }))).toEqual({
      name: 'reads each row as a plain object',
      message: 'A row read back is an instance of LoanEntity. An engine reads plain objects, each of which a check can then verify.',
    });
  });

  it('fails an engine that cannot filter by a path inside a JSON column', async () => {
    const flat = sqliteEngine({ jsonText: (column) => column });

    expect(await firstFailure(sqlEngineContract({ engine: flat, url: 'sqlite://flat' }))).toMatchObject({
      name: 'stores an object in a JSON column and filters by a path inside it',
      message: expect.stringMatching(/the rows filtered by payload\.status: expected \["sent"\], got \[\]/),
    });
  });
});

describe('documentEngineContract', () => {
  it('fails an engine that reads documents as instances of a class, which a check could not verify one by one', async () => {
    class Product {}
    const plain = memoryDocumentStore();
    const entities = Adapters.documentEngine({
      name: 'entities',
      schemes: ['entities'],
      client: (url) => {
        const client = plain.engine.client(url);
        return { ...client, find: async (name, where) => (await client.find(name, where)).map((document) => Object.assign(new Product(), document)) };
      },
    });

    expect(await firstFailure(documentEngineContract({ engine: entities, url: 'entities://a', writeAsService: plain.writeAsService }))).toEqual({
      name: 'reads each document as a plain object',
      message: 'A document read back is an instance of Product. An engine reads plain objects, each of which a check can then verify.',
    });
  });

  const firstFailingCaseName = async (faults: StoreFaults) =>
    (await firstFailure(documentEngineContract({ ...memoryDocumentStore(faults), url: 'memory://a' })))?.name;

  it('passes on an engine that does what the port asks, with or without a fingerprint', async () => {
    expect(await firstFailingCaseName({})).toBeUndefined();
    expect(await firstFailingCaseName({ fingerprint: true })).toBeUndefined();
  });

  const truncated = (round: (value: number) => number) => (document: Document) =>
    JSON.stringify(document, (_key, value: unknown) => (typeof value === 'number' ? round(value) : value));

  // Elasticsearch, for one, shows a write once its index is refreshed: an engine refreshing after its own writes only.
  it.each<[string, StoreFaults, string]>([
    ['does not see what the service has just written', { searchableLater: true }, 'reads what the service has just written'],
    ['keeps what a filtered read gave', { filteredReadsCached: true }, 'observes what the service updated in a collection'],
    ['gives every document a new identifier at each read', { newIdAtEveryRead: true }, 'observes what the service updated in a collection'],
    ['reads only the first page of a collection', { pageSize: 100 }, 'reads a large collection whole'],
    ['reads only the first page of a filtered collection', { filteredPageSize: 100 }, 'reads a large collection whole'],
    ['has a fingerprint blind to a list', { fingerprinted: ({ docId, label, price, product }) => [docId, label, price, (product as { warehouse?: string } | undefined)?.warehouse] }, 'fingerprints what the service updates, a decimal included'],
    ['repeats the first page of a collection', { repeatsFirstPage: 100 }, 'reads a large collection whole'],
    ['has a fingerprint blind to an update', { fingerprinted: (document) => document['docId'] }, 'fingerprints what the service updates, a decimal included'],
    ['has a fingerprint blind to a nested field', { fingerprinted: ({ docId, label, price }) => [docId, label, price] }, 'fingerprints what the service updates, a decimal included'],
    ['has a fingerprint that truncates decimals', { fingerprinted: truncated(Math.trunc) }, 'fingerprints what the service updates, a decimal included'],
    ['has a fingerprint that rounds decimals', { fingerprinted: truncated(Math.round) }, 'fingerprints what the service updates, a decimal included'],
    ['has a fingerprint that never moves for a filter', { constantFingerprintOfAFilter: true }, 'fingerprints what the service updates, a decimal included'],
  ])('fails an engine that %s', async (_fault, faults, failingCase) => {
    expect(await firstFailingCaseName(faults)).toBe(failingCase);
  });
});

function matchesPattern(key: string, pattern: string): boolean {
  return new RegExp(`^${pattern.split('*').join('.*')}$`).test(key);
}

/** Keys in memory, each a text or a hash, an expired one gone when read. */
function memoryCache(): CacheClient {
  const held = new Map<string, { readonly value: string | Record<string, string>; readonly until: number }>();
  const alive = (key: string) => {
    const entry = held.get(key);
    return entry !== undefined && Date.now() < entry.until ? entry.value : undefined;
  };
  return {
    scan: async (_cursor, pattern) => ({ cursor: '0', keys: [...held.keys()].filter((key) => alive(key) !== undefined && matchesPattern(key, pattern)) }),
    type: async (key) => {
      const value = alive(key);
      if (value === undefined) return 'none';
      return typeof value === 'string' ? 'string' : 'hash';
    },
    get: async (key) => (alive(key) as string | undefined) ?? null,
    hGetAll: async (key) => ({ ...(alive(key) as Record<string, string>) }),
    lRange: async () => [],
    sMembers: async () => [],
    zRange: async () => [],
    set: async (key, value) => void held.set(key, { value, until: Infinity }),
    hSet: async (key, fields) => void held.set(key, { value: { ...(alive(key) as Record<string, string> | undefined), ...fields }, until: Infinity }),
    pExpire: async (key, milliseconds) => void held.set(key, { value: alive(key) ?? '', until: Date.now() + milliseconds }),
    del: async (names) => names.forEach((key) => held.delete(key)),
    close: async () => undefined,
  };
}

/** A cache engine whose clients share one memory, `changes` replacing what it does badly. */
function cacheContractOf(changes: Partial<CacheClient> = {}): readonly ContractCase[] {
  const client = { ...memoryCache(), ...changes };
  return cacheEngineContract({ engine: Adapters.cacheEngine({ name: 'memory', schemes: ['memory'], client: () => client }), url: 'memory://cache' });
}

describe('cacheEngineContract', () => {
  afterEach(() => void vi.useRealTimers());

  /** Plays the contract without waiting for the time its cases let pass. */
  async function firstFailureInTime(cases: readonly ContractCase[]) {
    vi.useFakeTimers();
    const played = firstFailure(cases);
    await vi.advanceTimersByTimeAsync(10_000);
    return played;
  }

  it('passes on an engine that does what the port asks', async () => {
    expect(await firstFailureInTime(cacheContractOf())).toBeUndefined();
  });

  it('fails an engine that reads keys outside the pattern', async () => {
    const memory = memoryCache();

    expect(await firstFailureInTime(cacheContractOf({ ...memory, scan: () => memory.scan('0', '*') }))).toMatchObject({
      name: 'reads the keys of a pattern with their value, a string or a hash',
      message: expect.stringContaining('outside:contract'),
    });
  });

  it('fails an engine that never lets a key expire', async () => {
    expect(await firstFailureInTime(cacheContractOf({ pExpire: async () => undefined }))).toMatchObject({
      name: 'lets a key prepared with a time to live expire, a longer one kept',
    });
  });

  it('fails an engine whose prepared key expires at once', async () => {
    const memory = memoryCache();

    expect(await firstFailureInTime(cacheContractOf({ ...memory, pExpire: async (key) => memory.del([key]) }))).toMatchObject({ name: 'keeps a key prepared with a time to live until it has passed' });
  });

  it('fails an engine that gives every key the same time to live', async () => {
    const memory = memoryCache();

    expect(await firstFailureInTime(cacheContractOf({ ...memory, pExpire: (key) => memory.pExpire(key, 500) }))).toMatchObject({ name: 'lets a key prepared with a time to live expire, a longer one kept' });
  });

  it('fails an engine that reads a pattern as a prefix only', async () => {
    const memory = memoryCache();
    const prefixOnly = (cursor: string, pattern: string) => memory.scan(cursor, `${pattern.slice(0, pattern.indexOf('*'))}*`);

    expect(await firstFailureInTime(cacheContractOf({ ...memory, scan: prefixOnly }))).toMatchObject({ name: 'reads only the keys a pattern selects, a star in its middle included' });
  });

  it('fails an engine that reads only the first page of its keys', async () => {
    const memory = memoryCache();
    const firstPage = async (cursor: string, pattern: string) => ({ cursor: '0', keys: (await memory.scan(cursor, pattern)).keys.slice(0, 100) });

    expect(await firstFailureInTime(cacheContractOf({ ...memory, scan: firstPage }))).toMatchObject({ name: 'reads every key of a large set' });
  });

  it('passes on a store without hashes when told it has none', async () => {
    const memory = memoryCache();
    const withoutHashes: CacheClient = { ...memory, hSet: async () => Promise.reject(new Error('No hash here.')), hGetAll: async () => ({}) };
    const engine = Adapters.cacheEngine({ name: 'flat', schemes: ['flat'], client: () => withoutHashes });

    expect(await firstFailureInTime(cacheEngineContract({ engine, url: 'flat://a', hashes: false }))).toBeUndefined();
  });
});

describe('what a case of a contract checks with', () => {
  it('fails with the sentence of what the engine got wrong, only when the condition does not hold', () => {
    expect(() => expectThat(false, 'The insert is lost.')).toThrow(new Error('The insert is lost.'));
    expect(() => expectThat(true, 'The insert is lost.')).not.toThrow();
  });

  it('holds two values for the same data whatever the order of their keys, at any depth', () => {
    expect(() => expectSame([{ sku: 'mug', stock: { paris: 1, lyon: 2 } }], [{ stock: { lyon: 2, paris: 1 }, sku: 'mug' }], 'the products')).not.toThrow();
  });

  it('tells what was compared, what was expected and what the engine gave when the data differ, the order of a list included', () => {
    expect(() => expectSame(['lamp', 'mug'], ['mug', 'lamp'], 'the products')).toThrow('the products: expected ["mug","lamp"], got ["lamp","mug"].');
  });

  it('plays an expectation again until it holds', async () => {
    let delivered = 0;

    await eventually(() => expectThat((delivered += 1) === 3, 'The message is not delivered.'), 2_000);

    expect(delivered).toBe(3);
  });

  it('gives up an expectation that never holds, with its own failure', async () => {
    await expect(eventually(() => expectThat(false, 'The message is not delivered.'), 0)).rejects.toThrow('The message is not delivered.');
  });
});

describe('busEngineContract', () => {
  it('passes on a bus whose consumers each receive every message', async () => {
    const broker = sharedBroker();
    const engine = Adapters.busEngine({ name: 'memory', schemes: ['memory'], client: () => broker.client() });

    expect(await firstFailure(busEngineContract({ engine, config: { url: 'memory://bus' }, timeoutMs: 200 }))).toBeUndefined();
  });

  // Consuming a queue the service also reads takes its messages away: the contract catches it.
  it('fails a bus where observing steals the messages from the other consumer', async () => {
    const broker = sharedBroker({ competing: true });
    const engine = Adapters.busEngine({ name: 'queue', schemes: ['queue'], client: () => broker.client() });

    expect(await firstFailure(busEngineContract({ engine, config: { url: 'queue://bus' }, timeoutMs: 200 }))).toMatchObject({
      name: 'takes nothing away from another consumer of the topic: observing never steals',
    });
  });

  it('leaves out the topic created after the subscription for a broker that refuses to create one on its first publication', () => {
    const engine = Adapters.busEngine({ name: 'memory', schemes: ['memory'], client: () => sharedBroker().client() });
    const named = (createsTopicsOnPublish?: boolean) =>
      busEngineContract({ engine, config: { url: 'memory://bus' }, createsTopicsOnPublish }).map(({ name }) => name);

    expect(named()).toContain('delivers, within its scenario, a message on a topic created after the subscription');
    expect(named(false)).not.toContain('delivers, within its scenario, a message on a topic created after the subscription');
  });

  // SNS, for one, refuses a subscription to a topic that does not exist, and creates none on a publication.
  it('passes on a bus that creates no topic and refuses to subscribe to a missing one, when told so', async () => {
    const broker = sharedBroker();
    const strict = () => {
      const client = broker.client();
      return {
        ...client,
        subscribe: async (topics: readonly string[], deliver: (message: never) => void) => {
          const missing = topics.filter((topic) => !['contract.first', 'contract.second'].includes(topic));
          if (missing.length > 0) throw new Error(`No topic ${missing.join(', ')}.`);
          await client.subscribe(topics, deliver);
        },
      };
    };
    const engine = Adapters.busEngine({ name: 'fixed', schemes: ['fixed'], client: strict });

    expect(await firstFailure(busEngineContract({ engine, config: { url: 'fixed://bus' }, timeoutMs: 200, createsTopicsOnPublish: false }))).toBeUndefined();
  });

  // A topic that keeps its messages hands the earlier ones to a new subscriber: they would be credited to the first scenario.
  it('fails a bus that hands a new subscriber what its topics held before', async () => {
    const broker = sharedBroker({ replaying: true });
    const engine = Adapters.busEngine({ name: 'log', schemes: ['log'], client: () => broker.client() });

    expect(await firstFailure(busEngineContract({ engine, config: { url: 'log://bus' }, timeoutMs: 200 }))).toMatchObject({
      name: 'collects nothing a topic held before it subscribed',
    });
  });

  const lateBus = (says?: BusBacklog) => {
    const broker = sharedBroker({ deliversAfterMs: 20, says });
    return Adapters.busEngine({ name: 'fan-out', schemes: ['fanout'], client: () => broker.client() });
  };
  const contractOf = (engine: ReturnType<typeof lateBus>) => busEngineContract({ engine, config: { url: 'fanout://bus' }, timeoutMs: 200, settleBoundMs: 100, createsTopicsOnPublish: false });

  // Its message would be credited to the next scenario, and nothing would say so.
  it('fails a bus that says all has arrived while a message of the service is on its way', async () => {
    expect(await firstFailure(contractOf(lateBus('drained')))).toMatchObject({ name: 'says all has arrived only once a message of the service reached its watchers' });
  });

  it('passes on a bus that delivers late and says so', async () => {
    expect(await firstFailure(contractOf(lateBus()))).toBeUndefined();
  });

  it('passes on a bus that delivers late and says it cannot tell, a topic created after the subscription included', async () => {
    expect(await firstFailure(busEngineContract({ engine: lateBus('unknown'), config: { url: 'fanout://bus' }, timeoutMs: 200, settleBoundMs: 100 }))).toBeUndefined();
  });
});

/**
 * A broker where each client subscribes on its own. By default every subscriber receives every
 * message of its topics; `competing`, the consumers of a topic share one queue, and the first takes it;
 * `replaying`, a subscriber first receives what its topics held before it subscribed; `deliversAfterMs`, a message
 * reaches its subscribers later than its publication, as a topic that fans out to queues does; `says`, what every client
 * answers of its backlog, whatever is on its way.
 */
function sharedBroker(options: { competing?: boolean; replaying?: boolean; deliversAfterMs?: number; says?: BusBacklog } = {}) {
  const subscribers: Array<{ topics: readonly string[]; deliver: (message: never) => void }> = [];
  const held: Array<{ topic: string }> = [];
  let onTheirWay = 0;
  return {
    client: () => ({
      subscribe: async (topics: readonly string[], deliver: (message: never) => void) => {
        subscribers.push({ topics, deliver });
        if (options.replaying === true) for (const message of held.filter(({ topic }) => topics.includes(topic))) deliver(message as never);
      },
      publish: async (message: { topic: string }) => {
        held.push(message);
        const receivers = subscribers.filter((subscriber) => subscriber.topics.includes(message.topic));
        for (const subscriber of options.competing === true ? receivers.slice(0, 1) : receivers) {
          onTheirWay += 1;
          const deliver = () => void ((onTheirWay -= 1), subscriber.deliver(message as never));
          if (options.deliversAfterMs === undefined) deliver();
          else setTimeout(deliver, options.deliversAfterMs);
        }
      },
      backlog: async (): Promise<BusBacklog> => options.says ?? (onTheirWay > 0 ? 'pending' : 'drained'),
      close: async () => undefined,
    }),
  };
}
