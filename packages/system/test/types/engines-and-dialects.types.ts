import { type Row, type SqlValue, type StoreConfig } from '../../src/index';
import { type MongoCollection, type MongoDb } from '../../src/document/mongo-client';
import { type SqlDriver } from '../../src/sql/sql.driver';
import { Adapters } from '../../src/adapters';
import { Drivers, type InjectedDrivers, type Instances } from '../../src/internal';

/** Compiled, never run: a `@ts-expect-error` that stops being true, on a type that lets anything through, becomes an error itself. */
export const sqlValues: readonly SqlValue[] = ['mug', 3, true, null, new Date(0)];
// @ts-expect-error — an object reaches a statement as the text the dialect writes.
export const objectParameter: SqlValue = { sku: 'mug' };

export const readRow: Row = { sku: 'mug', stock: 3 };
// @ts-expect-error — a row is read by the names of its columns.
export const readLine: Row = 'mug;3';

export const sqlClient: Adapters.SqlClient = { query: async () => [readRow], close: async () => undefined };
// @ts-expect-error — a client gives rows, not a number of rows.
export const countingClient: Adapters.SqlClient = { query: async () => 3, close: async () => undefined };

export const catalogQuery: Adapters.CatalogQuery = { sql: 'SELECT name AS column_name FROM pragma_table_info(?)', params: ['orders'] };
// @ts-expect-error — a query of the catalog gives its parameters.
export const queryWithoutParameters: Adapters.CatalogQuery = { sql: 'SELECT name AS column_name FROM pragma_table_info(?)' };

export const catalog: Adapters.SqlCatalog = { primaryKeyOf: () => catalogQuery, tables: catalogQuery };
// @ts-expect-error — a query of the catalog is a statement with its parameters, not a text.
export const textualCatalog: Adapters.SqlCatalog = { primaryKeyOf: () => 'SELECT name FROM pragma_table_info' };

export const fingerprint: Adapters.SqlFingerprint = { select: (content) => `COUNT(*) AS n, SUM(HASH(${content.join(', ')})) AS h` };
// @ts-expect-error — a fingerprint is an expression the engine computes.
export const countedFingerprint: Adapters.SqlFingerprint = { select: () => 0 };

export const sqliteDialect: Adapters.SqlDialect = {
  engine: 'sqlite',
  quoteIdentifier: (identifier) => `"${identifier}"`,
  placeholder: () => '?',
  jsonText: (column, path) => `json_extract(${column}, '$.${path.join('.')}')`,
  parameter: (value) => String(value),
};
// @ts-expect-error — a dialect says how its engine quotes an identifier.
export const dialectWithoutQuotes: Adapters.SqlDialect = { engine: 'sqlite', placeholder: () => '?', jsonText: () => '', parameter: () => null };

export const document: Adapters.StoredDocument = { sku: 'mug', stock: { paris: 1 } };
// @ts-expect-error — a document is read by the names of its fields.
export const documentAsText: Adapters.StoredDocument = '{"sku":"mug"}';

export const documentClient: Adapters.DocumentClient = { engine: 'memory', find: async () => [document], insert: async () => undefined, deleteAll: async () => undefined, close: async () => undefined };
// @ts-expect-error — a client that cannot find a document observes nothing.
export const blindDocumentClient: Adapters.DocumentClient = { engine: 'memory', insert: async () => undefined, deleteAll: async () => undefined, close: async () => undefined };

export const productsCollection: MongoCollection = {
  find: () => ({ toArray: async () => [document] }),
  insertMany: async () => undefined,
  deleteMany: async () => undefined,
};
// @ts-expect-error — a collection of Mongo gives a cursor, not its documents.
export const collectionWithoutCursor: MongoCollection = { ...productsCollection, find: () => [document] };

export const openedConnection: MongoDb = { collection: () => productsCollection };
// @ts-expect-error — a connection gives its collections by their name.
export const connectionOfOneCollection: MongoDb = { collection: productsCollection };

export const scanPage: Adapters.ScanPage = { cursor: '0', keys: ['cart:alice'] };
// @ts-expect-error — the cursor of a scan is a text, whatever the version of the client.
export const numericCursor: Adapters.ScanPage = { cursor: 0, keys: ['cart:alice'] };

declare const redisClient: Adapters.CacheClient;
export const scannedKeys: Promise<Adapters.ScanPage> = redisClient.scan('0', 'cart:*');
// @ts-expect-error — a cache is read key by key through the port, never by a command of the engine.
void redisClient.mGet;

const sqlite = { name: 'sqlite', schemes: ['sqlite'], dialect: sqliteDialect, client: () => sqlClient };
export const sqlEngine: Adapters.SqlEngine = { ...sqlite, model: 'sql' };
// @ts-expect-error — a SQL engine has a dialect.
export const engineWithoutDialect: Adapters.SqlEngine = { model: 'sql', name: 'sqlite', schemes: ['sqlite'], client: () => sqlClient };

export const documentEngine: Adapters.DocumentEngine = { model: 'document', name: 'memory', schemes: ['memory'], client: () => documentClient };
// @ts-expect-error — a document engine gives a client of documents.
export const documentEngineOfRows: Adapters.DocumentEngine = { model: 'document', name: 'memory', schemes: ['memory'], client: () => sqlClient };

export const cacheEngine: Adapters.CacheEngine = { model: 'cache', name: 'memory', schemes: ['memory'], client: () => redisClient };
// @ts-expect-error — a cache engine gives a client of keys.
export const cacheEngineOfRows: Adapters.CacheEngine = { model: 'cache', name: 'memory', schemes: ['memory'], client: () => sqlClient };

declare const busClient: Adapters.BusClient;
export const busEngine: Adapters.BusEngine = { model: 'bus', name: 'memory', schemes: ['memory'], client: (config) => (config.topicPrefix === undefined ? busClient : busClient) };
// @ts-expect-error — a bus engine gives a client of messages.
export const busEngineOfRows: Adapters.BusEngine = { model: 'bus', name: 'memory', schemes: ['memory'], client: () => sqlClient };

export const engines: readonly Adapters.Engine[] = [sqlEngine, documentEngine, cacheEngine, busEngine];
// @ts-expect-error — an engine holds rows, documents, keys or messages.
export const graphEngine: Adapters.Engine = { model: 'graph', name: 'graph', schemes: ['graph'], client: () => sqlClient };

export const contractCase: Adapters.ContractCase = { name: 'reads each row as a plain object', run: async () => undefined };
// @ts-expect-error — a case of a contract proves what it names.
export const unprovedCase: Adapters.ContractCase = { name: 'reads each row as a plain object' };

export const sqlContract: Adapters.SqlContractOptions = { engine: sqlEngine, url: 'sqlite://contract', table: 'contract_rows' };
// @ts-expect-error — the SQL contract plays on a SQL engine.
export const sqlContractOnACache: Adapters.SqlContractOptions = { engine: cacheEngine, url: 'memory://contract' };

export const documentContract: Adapters.DocumentContractOptions = { engine: documentEngine, url: 'memory://contract', writeAsService: async () => undefined, collection: 'products' };
// @ts-expect-error — the document contract needs a way to write as a service does, without the engine.
export const documentContractThatWritesByTheEngine: Adapters.DocumentContractOptions = { engine: documentEngine, url: 'memory://contract' };
// @ts-expect-error — the document contract plays on a document engine.
export const documentContractOnRows: Adapters.DocumentContractOptions = { engine: sqlEngine, url: 'sqlite://contract', writeAsService: async () => undefined };

export const cacheContract: Adapters.CacheContractOptions = { engine: cacheEngine, url: 'memory://contract', prefix: 'contract:', hashes: false };
// @ts-expect-error — the cache contract plays on a cache engine.
export const cacheContractOnRows: Adapters.CacheContractOptions = { engine: sqlEngine, url: 'sqlite://contract' };

export const busContract: Adapters.BusContractOptions = { engine: busEngine, config: { url: 'memory://contract' }, topics: ['orders', 'shipments'] };
// @ts-expect-error — the bus contract publishes on two topics.
export const busContractOnOneTopic: Adapters.BusContractOptions = { engine: busEngine, config: { url: 'memory://contract' }, topics: ['orders'] };

export const store: StoreConfig = { url: 'mysql://localhost:3306/shop' };
// @ts-expect-error — a database is where its URL says, which names its engine too.
export const storeWithoutAddress: StoreConfig = { engine: 'mysql' };

declare const ordersDriver: SqlDriver;
export const instances: Instances<SqlDriver> = { default: ordersDriver, audit: ordersDriver };
// @ts-expect-error — an instance is a driver, not its address.
export const addressedInstances: Instances<SqlDriver> = { default: 'mysql://localhost:3306/shop' };

export const drivers: InjectedDrivers = { sql: instances, cache: { default: Drivers.cache('redis://localhost:6379') } };
// @ts-expect-error — the databases of an infra are named, even when it has only one.
export const unnamedDatabase: InjectedDrivers = { sql: ordersDriver };

// The dialects of the library hold to the port a third-party dialect fills.
export const builtInDialect: Adapters.SqlDialect = Adapters.dialects.mysql;
