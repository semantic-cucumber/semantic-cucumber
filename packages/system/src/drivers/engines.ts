import type { BusConfig } from '../bus/bus-config';
import type { DocumentClient } from '../document/document-client';
import type { MessageBusClient } from '../bus/clients/message-bus-client';
import type { RedisClient } from '../cache/redis-client';
import type { SqlClient } from '../sql/clients/sql-client';
import type { SqlDialect } from '../sql/clients/sql-dialect';
import { amqplibClient } from '../bus/clients/amqp.client';
import { kafkaBrokersOf } from '../bus/bus-url';
import { confluentKafkaClient } from '../bus/clients/kafka.client';
import { mongodbClient } from '../document/mongo-client';
import { mysql2Client } from '../sql/clients/mysql2.client';
import { pgClient } from '../sql/clients/pg.client';
import { redisClient } from '../cache/redis-client';
import { mysqlDialect, postgresDialect } from '../sql/clients/sql-dialect';

/** What a store holds, which decides the view that reads it: never the engine. */
export type EngineModel = 'sql' | 'document' | 'cache' | 'bus';

interface EngineIdentity {
  /** The engine's name, for messages: `sqlite`. */
  readonly name: string;
  /** The URL schemes that name it, without `:` or `//`: `['sqlite']`. */
  readonly schemes: readonly string[];
}

/** A SQL engine: a client that runs statements, and the dialect they are written in. */
export interface SqlEngine extends EngineIdentity {
  readonly model: 'sql';
  readonly dialect: SqlDialect;
  client(url: string): SqlClient;
}

/** A document engine: a client that finds, inserts and deletes nested documents. */
export interface DocumentEngine extends EngineIdentity {
  readonly model: 'document';
  client(url: string): DocumentClient;
}

/** A cache engine: a client that scans and reads keys. */
export interface CacheEngine extends EngineIdentity {
  readonly model: 'cache';
  client(url: string): RedisClient;
}

/** A bus engine: a client that subscribes and publishes. It receives the whole bus configuration. */
export interface BusEngine extends EngineIdentity {
  readonly model: 'bus';
  client(config: BusConfig): MessageBusClient;
}

export type Engine = SqlEngine | DocumentEngine | CacheEngine | BusEngine;

/** The gesture of the infra that takes each model, for the sentence that redirects a URL. */
const GESTURES: Readonly<Record<EngineModel, string>> = {
  sql: 'back().withDatabase({ url })',
  document: 'back().withDatabase({ url })',
  cache: 'back().withCache({ url })',
  bus: 'back().withBus({ url })',
};

const MODEL_NAMES: Readonly<Record<EngineModel, string>> = {
  sql: 'a SQL database',
  document: 'a document database',
  cache: 'a cache',
  bus: 'a message bus',
};

const BUILT_IN: readonly Engine[] = [
  { model: 'sql', name: 'mysql', schemes: ['mysql'], dialect: mysqlDialect, client: mysql2Client },
  { model: 'sql', name: 'postgres', schemes: ['postgres', 'postgresql'], dialect: postgresDialect, client: pgClient },
  { model: 'document', name: 'mongo', schemes: ['mongodb', 'mongodb+srv'], client: (url) => mongodbClient({ url }) },
  { model: 'cache', name: 'redis', schemes: ['redis', 'rediss'], client: redisClient },
  {
    model: 'bus',
    name: 'kafka',
    schemes: ['kafka'],
    client: (config) => confluentKafkaClient({ brokers: kafkaBrokersOf(config.url), groupId: config.groupId, clientId: config.clientId }),
  },
  { model: 'bus', name: 'rabbitmq', schemes: ['amqp', 'amqps'], client: (config) => amqplibClient({ url: config.url, exchange: config.exchange }) },
];

const registered = new Map<string, Engine>();

function register(engine: Engine): void {
  const schemes = engine.schemes.map(normalizedScheme);
  if (schemes.length === 0) throw new Error(`The engine "${engine.name}" names no URL scheme.`);
  for (const scheme of schemes) {
    const known = registered.get(scheme);
    // Replacing an engine in silence would change what an infra observes without a line changing.
    if (known !== undefined && known !== engine) {
      throw new Error(`The scheme "${scheme}://" already names the engine "${known.name}": "${engine.name}" cannot take it.`);
    }
  }
  for (const scheme of schemes) registered.set(scheme, engine);
}

function restoreBuiltIns(): void {
  registered.clear();
  for (const engine of BUILT_IN) register(engine);
}

restoreBuiltIns();

/**
 * The engine a URL names, by its scheme alone — the infra chooses the engine, never the view.
 * The URL is never echoed: it may carry a password.
 */
function engineOf(url: string): Engine {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]?.toLowerCase();
  const engine = scheme === undefined ? undefined : registered.get(scheme);
  if (engine !== undefined) return engine;
  const known = [...registered.keys()].map((supported) => `${supported}://`).join(', ');
  const named = scheme === undefined ? 'this URL' : `"${scheme}://" URLs`;
  throw new Error(`No engine for ${named}. Known: ${known}. Another engine is registered with Engines.register(…).`);
}

/**
 * The engine of a URL, checked against the models a gesture of the infra takes: a `redis://` URL
 * given to `withDatabase` names a cache, and the sentence says where it goes.
 */
export function engineFor<M extends EngineModel>(url: string, models: readonly M[], gesture: string): Extract<Engine, { model: M }> {
  const engine = engineOf(url);
  if ((models as readonly EngineModel[]).includes(engine.model)) return engine as Extract<Engine, { model: M }>;
  throw new Error(
    `A ${engine.schemes[0]}:// URL names ${MODEL_NAMES[engine.model]} (${engine.name}), which ${gesture} does not take. ` +
      `Declare it with ${GESTURES[engine.model]}.`,
  );
}

function normalizedScheme(scheme: string): string {
  return scheme.toLowerCase().replace(/:?(\/\/)?$/, '');
}

/**
 * `Engines.` — where the engines live, and how another one joins. An engine is a
 * client behind the port of its model, named by its URL schemes; once registered, the infra takes
 * its URL like any other: `back().withDatabase({ url: 'sqlite:///tmp/shop.db' })`.
 *
 * ```ts
 * export const sqlite = Engines.sql({ name: 'sqlite', schemes: ['sqlite'], dialect: sqliteDialect, client: sqliteClient });
 * Engines.register(sqlite);   // in init.ts, before the infra
 * ```
 *
 * The built-in engines are registered the same way: a third-party engine is no second-class one.
 */
export const Engines = {
  sql: (engine: Omit<SqlEngine, 'model'>): SqlEngine => ({ ...engine, model: 'sql' }),
  document: (engine: Omit<DocumentEngine, 'model'>): DocumentEngine => ({ ...engine, model: 'document' }),
  cache: (engine: Omit<CacheEngine, 'model'>): CacheEngine => ({ ...engine, model: 'cache' }),
  bus: (engine: Omit<BusEngine, 'model'>): BusEngine => ({ ...engine, model: 'bus' }),
  /** Makes engines known to the infra. A scheme already taken by another engine is refused. */
  register(...engines: readonly Engine[]): void {
    for (const engine of engines) register(engine);
  },
  /** The engine a URL names — or a sentence listing the known schemes. */
  of: engineOf,
  /** The registered engines, built-in ones first. */
  list(): readonly Engine[] {
    return [...new Set(registered.values())];
  },
  /** Back to the built-in engines only — for tests, which must not leak an engine to the next. */
  forget: restoreBuiltIns,
} as const;
