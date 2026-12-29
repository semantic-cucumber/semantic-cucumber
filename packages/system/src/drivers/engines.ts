import type { Adapters } from '../adapters';
import type { BusConfig } from '../bus/bus-config';
import type { DocumentClient } from '../document/document-client';
import type { BusClient } from '../bus/clients/message-bus-client';
import type { CacheClient } from '../cache/redis-client';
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

export interface SqlEngineShape extends EngineIdentity {
  readonly model: 'sql';
  readonly dialect: SqlDialect;
  client(url: string): SqlClient;
}

export type SqlEngine = Adapters.SqlEngine;

export interface DocumentEngineShape extends EngineIdentity {
  readonly model: 'document';
  client(url: string): DocumentClient;
}

export type DocumentEngine = Adapters.DocumentEngine;

export interface CacheEngineShape extends EngineIdentity {
  readonly model: 'cache';
  client(url: string): CacheClient;
}

export type CacheEngine = Adapters.CacheEngine;

export interface BusEngineShape extends EngineIdentity {
  readonly model: 'bus';
  client(config: BusConfig): BusClient;
}

export type BusEngine = Adapters.BusEngine;

export type Engine = Adapters.Engine;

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

export function enginesByScheme(extraEngines: readonly Engine[]): ReadonlyMap<string, Engine> {
  const byScheme = new Map<string, Engine>();
  for (const engine of [...BUILT_IN, ...extraEngines]) addSchemesOf(engine, byScheme);
  return byScheme;
}

function addSchemesOf(engine: Engine, byScheme: Map<string, Engine>): void {
  const schemes = engine.schemes.map(normalizedScheme);
  if (schemes.length === 0) throw new Error(`The engine "${engine.name}" names no URL scheme.`);
  for (const scheme of schemes) {
    const known = byScheme.get(scheme);
    // Replacing an engine in silence would change what an infra observes without a line changing.
    if (known !== undefined && known !== engine) {
      throw new Error(`The scheme "${scheme}://" already names the engine "${known.name}": "${engine.name}" cannot take it.`);
    }
    byScheme.set(scheme, engine);
  }
}

/**
 * The engine a URL names, by its scheme alone — the infra chooses the engine, never the view.
 * The URL is never echoed: it may carry a password.
 */
export function engineOf(url: string, extraEngines: readonly Engine[] = []): Engine {
  const byScheme = enginesByScheme(extraEngines);
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]?.toLowerCase();
  const engine = scheme === undefined ? undefined : byScheme.get(scheme);
  if (engine !== undefined) return engine;
  const known = [...byScheme.keys()].map((supported) => `${supported}://`).join(', ');
  const named = scheme === undefined ? 'this URL' : `"${scheme}://" URLs`;
  throw new Error(`No engine for ${named}. Known: ${known}. An engine of the project is listed in back({ extraEngines: [engine] }).`);
}

/**
 * The engine of a URL, checked against the models a gesture of the infra takes: a `redis://` URL
 * given to `withDatabase` names a cache, and the sentence says where it goes.
 */
export function engineFor<M extends EngineModel>(url: string, models: readonly M[], gesture: string, extraEngines: readonly Engine[] = []): Extract<Engine, { model: M }> {
  const engine = engineOf(url, extraEngines);
  if ((models as readonly EngineModel[]).includes(engine.model)) return engine as Extract<Engine, { model: M }>;
  throw new Error(
    `A ${engine.schemes[0]}:// URL names ${MODEL_NAMES[engine.model]} (${engine.name}), which ${gesture} does not take. ` +
      `Declare it with ${GESTURES[engine.model]}.`,
  );
}

function normalizedScheme(scheme: string): string {
  return scheme.toLowerCase().replace(/:?(\/\/)?$/, '');
}
