import * as fs from 'node:fs';
import * as path from 'node:path';
import { WiremockDriver, type BaselineData } from '../http/wiremock.driver';
import { fetchWiremockAdminClient } from '../http/wiremock-admin-client';
import { DocumentDriver } from '../document/document.driver';
import { mongodbClient, type MongoDb } from '../document/mongo-client';
import { MessageBusDriver } from '../bus/message-bus.driver';
import type { BusConfig } from '../bus/bus-config';
import { engineFor, type Engine } from './engines';
import { PushDriver } from '../push/push.driver';
import type { PushClient } from '../push/push-client';
import { BrowserDriver } from '../browser/browser.driver';
import type { BrowserClient } from '../browser/browser-client';
import { BrowserApiDriver, type BrowserNetwork, type WebSocketRouteHandle } from '../browser/browser-api.driver';
import { pageSocketClient } from '../push/transports/page-socket.client';
import type { FrameConvention } from '../push/transports/frame-codec';
import { SqlDriver } from '../sql/sql.driver';
import { CacheDriver } from '../cache/cache.driver';
import type { WiremockAdminClient } from '../http/wiremock-admin-client';
import type { SqlClient } from '../sql/clients/sql-client';
import type { SqlDialect } from '../sql/clients/sql-dialect';

/**
 * Discoverable through autocompletion, like `Systems.` and `Actors.`: each factory folds client and driver into one
 * call. The driver classes stay exported for a case a factory does not cover (a home-made client, a mock).
 */
export const Drivers = {
  /**
   * The optional baseline points at the project's native WireMock folders (`mappings/`, `files/`), loaded by the
   * library's own `BeforeAll`. The file system is read at load time, not at import: a dry run never touches it.
   */
  wiremock: (baseUrl: string, options?: { baseline?: MockBaseline }): WiremockDriver =>
    WiremockDriver.of(
      fetchWiremockAdminClient(baseUrl),
      options?.baseline === undefined ? undefined : () => readBaseline(options.baseline as MockBaseline),
    ),
  /**
   * A document driver on a Mongo `Connection`/`Db` already open (mongoose), which the library
   * borrows and never closes. With a URL, prefer `Drivers.document(url)`: the library owns it.
   */
  mongo: (db: MongoDb): DocumentDriver => DocumentDriver.of(mongodbClient(db)),
  /** The bus driver: topics observed and events published, the engine named by the URL — `kafka://`, `amqp://`… */
  bus: (config: BusConfig, extraEngines?: readonly Engine[]): MessageBusDriver =>
    MessageBusDriver.of(engineFor(config.url, ['bus'], 'withBus', extraEngines).client(config), { topicPrefix: config.topicPrefix }),
  /** A SQL driver over a client already built, and the dialect its queries are written in. */
  sqlOver: (client: SqlClient, dialect: SqlDialect): SqlDriver => SqlDriver.of(client, dialect),
  /** The mock server's driver over a client already built. */
  wiremockOver: (client: WiremockAdminClient): WiremockDriver => WiremockDriver.of(client),
  /** The push driver (family `push`): the messages pushed to the suite's client, and what a view sends. */
  push: (client: PushClient): PushDriver => PushDriver.of(client),
  /** The corpus provides the client: imposing a client factory would bring a browser into the library. */
  browser: (client: BrowserClient): BrowserDriver => BrowserDriver.of(client),
  /** The front-end twin of `Drivers.wiremock`, over the browser's network interception provided by the corpus. */
  browserApi: (network: BrowserNetwork): BrowserApiDriver => BrowserApiDriver.of(network),
  /**
   * The push driver over the page's own socket, intercepted by `routeWebSocket`: what the page sends, for a
   * `Systems.PushChannel` view. The reference client wires it in `front()`; another browser tool wires it here.
   */
  pageSocket: (socket: WebSocketRouteHandle, convention?: FrameConvention): PushDriver =>
    PushDriver.of(pageSocketClient(socket, convention)),
  /** The SQL driver: state as rows, the engine named by the URL — `mysql://`, `postgres://`… */
  sql: (url: string, extraEngines?: readonly Engine[]): SqlDriver => {
    const engine = engineFor(url, ['sql'], 'withDatabase', extraEngines);
    return SqlDriver.of(engine.client(url), engine.dialect);
  },
  /** The document driver: state as nested documents, the engine named by the URL — `mongodb://`… */
  document: (url: string, extraEngines?: readonly Engine[]): DocumentDriver => DocumentDriver.of(engineFor(url, ['document'], 'withDatabase', extraEngines).client(url)),
  /** The cache driver: state as keys, the engine named by the URL — `redis://`… */
  cache: (url: string, extraEngines?: readonly Engine[]): CacheDriver => CacheDriver.of(engineFor(url, ['cache'], 'withCache', extraEngines).client(url)),
} as const;

/** The library does not guess where the folders are: the project points at them. */
export interface MockBaseline {
  readonly mappings?: string;
  readonly files?: string;
}

function filesUnder(root?: string): { name: string; content: Buffer<ArrayBuffer> }[] {
  if (root === undefined) return [];
  // Loading replaces every mapping of the server: a folder written wrong would leave it without any, and say nothing.
  if (!fs.existsSync(root)) throw new Error(`The baseline of the mock server points at a folder that does not exist: ${root}`);

  const collect = (dir: string): { name: string; content: Buffer<ArrayBuffer> }[] =>
    fs.readdirSync(dir).flatMap((entry) => {
      const absolute = path.join(dir, entry);
      return fs.statSync(absolute).isDirectory()
        ? collect(absolute)
        : [{ name: path.relative(root, absolute).split(path.sep).join('/'), content: fs.readFileSync(absolute) }];
    });

  return collect(root);
}

function readBaseline(baseline: MockBaseline): BaselineData {
  return {
    mappings: filesUnder(baseline.mappings).map((file) => JSON.parse(file.content.toString('utf8')) as unknown),
    files: filesUnder(baseline.files),
  };
}
