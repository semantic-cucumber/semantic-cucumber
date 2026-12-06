import * as fs from 'node:fs';
import * as path from 'node:path';
import { forgetDrivers } from './driver-registry';
import { WiremockDriver, type BaselineData } from '../http/wiremock.driver';
import { fetchClient } from '../http/http-client';
import { DocumentDriver } from '../document/document.driver';
import { mongodbClient, type MongoDb } from '../document/mongo-client';
import { MessageBusDriver } from '../bus/message-bus.driver';
import type { BusConfig } from '../bus/bus-config';
import { engineFor } from './engines';
import { PushDriver } from '../push/push.driver';
import type { PushClient } from '../push/push-client';
import { BrowserDriver } from '../browser/browser.driver';
import type { BrowserClient } from '../browser/browser-client';
import { BrowserApiDriver, type BrowserNetwork, type WebSocketRouteHandle } from '../browser/browser-api.driver';
import { pageSocketClient } from '../push/transports/page-socket.client';
import type { FrameConvention } from '../push/transports/frame-codec';
import { SqlDriver } from '../sql/sql.driver';
import { RedisDriver } from '../cache/redis.driver';

/**
 * Discoverable through autocompletion, like `Systems.` and `Actors.`: each factory folds client and driver into one
 * call. The driver classes and client factories stay exported for a case a factory does not cover (a home-made
 * client, a mock).
 */
export const Drivers = {
  /** For tests, which must not contaminate each other. */
  forget: forgetDrivers,
  /**
   * The optional baseline points at the project's native WireMock folders (`mappings/`, `files/`), loaded by the
   * library's own `BeforeAll`. The file system is read at load time, not at import: a dry run never touches it.
   */
  wiremock: (baseUrl: string, options?: { baseline?: MockBaseline }): WiremockDriver =>
    new WiremockDriver(
      fetchClient(baseUrl),
      options?.baseline === undefined ? undefined : () => readBaseline(options.baseline as MockBaseline),
    ),
  /**
   * A document driver on a Mongo `Connection`/`Db` already open (mongoose), which the library
   * borrows and never closes. With a URL, prefer `Drivers.document(url)`: the library owns it.
   */
  mongo: (db: MongoDb): DocumentDriver => new DocumentDriver(mongodbClient(db)),
  /** The bus driver: topics observed and events published, the engine named by the URL — `kafka://`, `amqp://`… */
  bus: (config: BusConfig): MessageBusDriver =>
    new MessageBusDriver(engineFor(config.url, ['bus'], 'Drivers.bus').client(config), { topicPrefix: config.topicPrefix }),
  /** The push driver (family `push`): the messages pushed to the suite's client, and what a view sends. */
  push: (client: PushClient): PushDriver => new PushDriver(client),
  /** The corpus provides the client: imposing a client factory would bring a browser into the library. */
  browser: (client: BrowserClient): BrowserDriver => new BrowserDriver(client),
  /** The front-end twin of `Drivers.wiremock`, over the browser's network interception provided by the corpus. */
  browserApi: (network: BrowserNetwork): BrowserApiDriver => new BrowserApiDriver(network),
  /**
   * The push driver over the page's own socket, intercepted by `routeWebSocket`: what the page sends, for a
   * `Systems.PushChannel` view. The reference client wires it in `front()`; another browser tool wires it here.
   */
  pageSocket: (socket: WebSocketRouteHandle, convention?: FrameConvention): PushDriver =>
    new PushDriver(pageSocketClient(socket, convention)),
  /** The SQL driver: state as rows, the engine named by the URL — `mysql://`, `postgres://`… */
  sql: (url: string): SqlDriver => {
    const engine = engineFor(url, ['sql'], 'Drivers.sql');
    return new SqlDriver(engine.client(url), engine.dialect);
  },
  /** The document driver: state as nested documents, the engine named by the URL — `mongodb://`… */
  document: (url: string): DocumentDriver => new DocumentDriver(engineFor(url, ['document'], 'Drivers.document').client(url)),
  /** The cache driver: state as keys, the engine named by the URL — `redis://`… */
  cache: (url: string): RedisDriver => new RedisDriver(engineFor(url, ['cache'], 'Drivers.cache').client(url)),
} as const;

/** The library does not guess where the folders are: the project points at them. */
export interface MockBaseline {
  readonly mappings?: string;
  readonly files?: string;
}

function filesUnder(root?: string): { name: string; content: string }[] {
  if (root === undefined || !fs.existsSync(root)) return [];

  const collect = (dir: string): { name: string; content: string }[] =>
    fs.readdirSync(dir).flatMap((entry) => {
      const absolute = path.join(dir, entry);
      return fs.statSync(absolute).isDirectory()
        ? collect(absolute)
        : [{ name: entry, content: fs.readFileSync(absolute, 'utf8') }];
    });

  return collect(root);
}

function readBaseline(baseline: MockBaseline): BaselineData {
  return {
    mappings: filesUnder(baseline.mappings).map((file) => JSON.parse(file.content) as unknown),
    files: filesUnder(baseline.files),
  };
}
