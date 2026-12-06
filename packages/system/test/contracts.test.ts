import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { busEngineContract } from '../src/contracts/bus.contract';
import { documentEngineContract } from '../src/contracts/document.contract';
import { sqlEngineContract } from '../src/contracts/sql.contract';
import type { ContractCase } from '../src/contracts/contract';
import type { Document, DocumentClient } from '../src/document/document-client';
import { Engines, type SqlEngine } from '../src/drivers/engines';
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
  return Engines.sql({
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

/** Documents in memory, filtered by path. */
function memoryDocumentEngine(options: { fingerprint?: boolean } = {}) {
  const collections = new Map<string, Document[]>();
  const valueAt = (document: Document, path: string): unknown =>
    path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], document);
  const matches = (document: Document, where: Where) => Object.entries(where).every(([path, value]) => valueAt(document, path) === value);
  const of = (name: string) => collections.get(name) ?? collections.set(name, []).get(name)!;

  const client: DocumentClient = {
    engine: 'memory',
    find: async (name, where) => of(name).filter((document) => matches(document, where)).map((document) => structuredClone(document)),
    insert: async (name, document) => void of(name).push(structuredClone(document)),
    deleteAll: async (name, where) => void collections.set(name, of(name).filter((document) => !matches(document, where))),
    ...(options.fingerprint === true
      ? { fingerprint: async (name: string, where: Where) => JSON.stringify(of(name).filter((document) => matches(document, where)).map((d) => d['docId']).sort()) }
      : {}),
    close: async () => undefined,
  };
  return Engines.document({ name: 'memory', schemes: ['memory'], client: () => client });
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
    const entities = Engines.sql({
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
    const plain = memoryDocumentEngine();
    const entities = Engines.document({
      name: 'entities',
      schemes: ['entities'],
      client: (url) => {
        const client = plain.client(url);
        return { ...client, find: async (name, where) => (await client.find(name, where)).map((document) => Object.assign(new Product(), document)) };
      },
    });

    expect(await firstFailure(documentEngineContract({ engine: entities, url: 'entities://a' }))).toEqual({
      name: 'reads each document as a plain object',
      message: 'A document read back is an instance of Product. An engine reads plain objects, each of which a check can then verify.',
    });
  });

  it('passes on an engine that does what the port asks, with or without a fingerprint', async () => {
    expect(await firstFailure(documentEngineContract({ engine: memoryDocumentEngine(), url: 'memory://a' }))).toBeUndefined();
    expect(await firstFailure(documentEngineContract({ engine: memoryDocumentEngine({ fingerprint: true }), url: 'memory://b' }))).toBeUndefined();
  });
});

describe('busEngineContract', () => {
  it('passes on a bus whose consumers each receive every message', async () => {
    const broker = sharedBroker();
    const engine = Engines.bus({ name: 'memory', schemes: ['memory'], client: () => broker.client() });

    expect(await firstFailure(busEngineContract({ engine, config: { url: 'memory://bus' }, timeoutMs: 200 }))).toBeUndefined();
  });

  // Consuming a queue the service also reads takes its messages away: the contract catches it.
  it('fails a bus where observing steals the messages from the other consumer', async () => {
    const broker = sharedBroker({ competing: true });
    const engine = Engines.bus({ name: 'queue', schemes: ['queue'], client: () => broker.client() });

    expect(await firstFailure(busEngineContract({ engine, config: { url: 'queue://bus' }, timeoutMs: 200 }))).toMatchObject({
      name: 'takes nothing away from another consumer of the topic: observing never steals',
    });
  });

  it('leaves out the topic created after the subscription for a broker that refuses to create one on its first publication', () => {
    const engine = Engines.bus({ name: 'memory', schemes: ['memory'], client: () => sharedBroker().client() });
    const named = (createsTopicsOnPublish?: boolean) =>
      busEngineContract({ engine, config: { url: 'memory://bus' }, createsTopicsOnPublish }).map(({ name }) => name);

    expect(named()).toContain('delivers, within its scenario, a message on a topic created after the subscription');
    expect(named(false)).not.toContain('delivers, within its scenario, a message on a topic created after the subscription');
  });

  // A topic that keeps its messages hands the earlier ones to a new subscriber: they would be credited to the first scenario.
  it('fails a bus that hands a new subscriber what its topics held before', async () => {
    const broker = sharedBroker({ replaying: true });
    const engine = Engines.bus({ name: 'log', schemes: ['log'], client: () => broker.client() });

    expect(await firstFailure(busEngineContract({ engine, config: { url: 'log://bus' }, timeoutMs: 200 }))).toMatchObject({
      name: 'collects nothing a topic held before it subscribed',
    });
  });
});

/**
 * A broker where each client subscribes on its own. By default every subscriber receives every
 * message of its topics; `competing`, the consumers of a topic share one queue, and the first takes it;
 * `replaying`, a subscriber first receives what its topics held before it subscribed.
 */
function sharedBroker(options: { competing?: boolean; replaying?: boolean } = {}) {
  const subscribers: Array<{ topics: readonly string[]; deliver: (message: never) => void }> = [];
  const held: Array<{ topic: string }> = [];
  return {
    client: () => ({
      subscribe: async (topics: readonly string[], deliver: (message: never) => void) => {
        subscribers.push({ topics, deliver });
        if (options.replaying === true) for (const message of held.filter(({ topic }) => topics.includes(topic))) deliver(message as never);
      },
      publish: async (message: { topic: string }) => {
        held.push(message);
        const receivers = subscribers.filter((subscriber) => subscriber.topics.includes(message.topic));
        for (const subscriber of options.competing === true ? receivers.slice(0, 1) : receivers) subscriber.deliver(message as never);
      },
      close: async () => undefined,
    }),
  };
}
