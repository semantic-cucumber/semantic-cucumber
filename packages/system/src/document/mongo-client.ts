import type { Document, DocumentClient } from './document-client';
import { loadOptional } from '../drivers/interop';
import type { Row } from '../sql/clients/sql-client';
import type { Where } from '../sql/where';

/**
 * Structural, so compiling never requires `@types/mongodb`. `mongoose.connection` (the `Connection`, not `.db`) fits:
 * its `.collection(name)` buffers until the connection opens, so the driver can be built before `connect()`.
 */
export interface MongoCollection {
  find(filter: Record<string, unknown>): { toArray(): Promise<Row[]> };
  aggregate(pipeline: readonly Record<string, unknown>[]): { toArray(): Promise<Row[]> };
  insertMany(docs: readonly Row[]): Promise<unknown>;
  deleteMany(filter: Record<string, unknown>): Promise<unknown>;
}

export interface MongoDb {
  collection(name: string): MongoCollection;
}

export interface MongoUrlConfig {
  readonly url: string;
}

/**
 * `mongodbClient({ url })` owns the connection (opened on first use through the optional `mongodb` driver, closed by
 * `close()`) and is preferred; `mongodbClient(db)` borrows an open `Db`/`Connection`, and `close()` is then a no-op.
 */
export function mongodbClient(source: MongoDb | MongoUrlConfig): DocumentClient {
  if ('url' in source) {
    const connection = lazyConnection(source.url);
    return mongoDocumentClient(async (name) => (await connection.open()).db().collection(name), connection.close);
  }
  return mongoDocumentClient(async (name) => source.collection(name), async () => undefined);
}

function mongoDocumentClient(collection: (name: string) => Promise<MongoCollection>, close: () => Promise<void>): DocumentClient {
  return {
    engine: 'mongo',
    async find(name: string, where: Where): Promise<Document[]> {
      return (await collection(name)).find({ ...where }).toArray();
    },
    async insert(name: string, document: Document): Promise<void> {
      await (await collection(name)).insertMany([document]);
    },
    async deleteAll(name: string, where: Where): Promise<void> {
      await (await collection(name)).deleteMany({ ...where });
    },
    // Count + a sum of per-document hashes, computed by the server: order-independent and
    // content-sensitive, like SQL's, so a watched collection is never read whole.
    async fingerprint(name: string, where: Where): Promise<string> {
      const [summary] = await (await collection(name))
        .aggregate([
          { $match: { ...where } },
          { $group: { _id: null, n: { $sum: 1 }, h: { $sum: { $toHashedIndexKey: '$$ROOT' } } } },
        ])
        .toArray();
      return `${String(summary?.['n'] ?? 0)}:${String(summary?.['h'] ?? 0)}`;
    },
    close,
  };
}

/** Opened on first use: opening in the constructor would cost a database to whoever never reads one, and be async. */
function lazyConnection(url: string): { open(): Promise<NativeMongoClient>; close(): Promise<void> } {
  let client: Promise<NativeMongoClient> | null = null;
  return {
    open() {
      if (client !== null) return client;
      const opening = openMongoClient(url).catch((error: unknown) => {
        // A failed connection is not kept: the next call retries instead of replaying the error.
        if (client === opening) client = null;
        throw error;
      });
      client = opening;
      return opening;
    },
    async close() {
      if (client === null) return;
      const open = client;
      client = null;
      await (await open).close();
    },
  };
}

interface NativeMongoClient {
  connect(): Promise<unknown>;
  db(name?: string): { collection(name: string): MongoCollection };
  close(): Promise<void>;
}

interface MongodbModule {
  MongoClient: new (url: string) => NativeMongoClient;
}

async function openMongoClient(url: string): Promise<NativeMongoClient> {
  const mongodb = await loadOptional<MongodbModule>('mongodb', 'MongoClient', 'npm i -D mongodb');
  const client = new mongodb.MongoClient(url);
  await client.connect();
  return client;
}
