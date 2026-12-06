import { DEFAULT_INSTANCE, useDrivers, type InjectedDrivers, type Instances } from './driver-registry';
import { Drivers, type MockBaseline } from './drivers';
import type { BusConfig, MessageFactory } from '../bus/bus-config';
import { engineFor } from './engines';
import type { PushClient } from '../push/push-client';
import { pushClientFor, type PushTransport, type PushTransports } from '../push/transports/push-transports';

/** Where a database or a cache is: the scheme of the URL names its engine. */
export interface StoreConfig {
  readonly url: string;
}

/** Declared here and reused by cucumber's `Send`, which imports system and not the reverse. */
export interface OutgoingHttpRequest {
  readonly method: string;
  readonly path: string;
  /** `?a=1&b=2`, the actor's parameters and the call's merged. */
  readonly query?: string;
  readonly headers: Readonly<Record<string, string>>;
  /** An object (sent as JSON), a `FormData`, a `URLSearchParams`, bytes, or a string with its `Content-Type`. */
  readonly body?: unknown;
}

/**
 * The headers of a response, the shape Node, axios and supertest give: lowercase names, since HTTP
 * ignores their case, and `set-cookie` always a list, since cookies cannot be joined by a comma.
 */
export interface HttpResponseHeaders {
  readonly [name: string]: string | readonly string[] | undefined;
  readonly 'set-cookie'?: readonly string[];
  readonly 'content-type'?: string;
  readonly location?: string;
  readonly etag?: string;
}

/** What a call returns: the body read by its type, typed by the action. */
export interface HttpResponse<B = unknown> {
  readonly status: number;
  readonly headers: HttpResponseHeaders;
  readonly body: B;
}

/** A custom HTTP transport: the way out for authentication and headers. */
export type SendRequest = (request: OutgoingHttpRequest) => Promise<HttpResponse>;

/**
 * Three forms:
 * - `back({ baseUrl })`: the library builds the sender that drives the SUT;
 * - `back({ send, baseUrl })`: a custom sender; `baseUrl` only tells where the application is, to recognize the
 *   requests a `When` sends it. `send` alone stays valid for an in-process service without network;
 * - bare `back()`: for a corpus that drives the SUT itself, or a service tested through its events only.
 */
export interface BackConfig {
  readonly baseUrl?: string;
  readonly send?: SendRequest;
}

/** Structural mirror of cucumber's `Publish`. */
export type PublishEvent = (outgoing: {
  readonly topic: string;
  readonly message: unknown;
  readonly key?: string;
  readonly headers: Readonly<Record<string, string>>;
}) => Promise<void>;

/**
 * An immutable builder that connects nothing: each `.withX` takes configuration, never a driver instance, so
 * the technical means stays out of the corpus surface. `activate()`, called by `initSemantics({ infra })`, registers it.
 */
export class BackInfra {
  private constructor(
    private readonly drivers: InjectedDrivers,
    private readonly transport: { readonly baseUrl: string } | SendRequest | undefined,
    private readonly applicationUrl: string | undefined,
    private readonly factories: Readonly<Record<string, MessageFactory>> | undefined = undefined,
    private readonly declaredApi: string | undefined = undefined,
  ) {}

  /** @internal — use `back(...)`. */
  static from(config?: BackConfig): BackInfra {
    return new BackInfra({}, transportOf(config), config?.baseUrl);
  }

  /**
   * The URL scheme picks the engine: `mysql://`/`postgres://` hold rows, `mongodb://` documents. Unnamed, the default
   * database; named, the one a view designates with `database: '<name>'`.
   */
  withDatabase(config: StoreConfig): BackInfra;
  withDatabase(name: string, config: StoreConfig): BackInfra;
  withDatabase(nameOrConfig: string | StoreConfig, maybeConfig?: StoreConfig): BackInfra {
    const [name, config] = instanceAndConfig(nameOrConfig, maybeConfig, 'withDatabase');
    if (engineFor(config.url, ['sql', 'document'], 'withDatabase').model === 'document') {
      return this.plus({ document: this.withInstance('document', this.drivers.document, name, Drivers.document(config.url)) });
    }
    return this.plus({ sql: this.withInstance('sql', this.drivers.sql, name, Drivers.sql(config.url)) });
  }

  /** A **cache** of the service (Redis) — *observation* by key pattern. Named like a database. */
  withCache(config: StoreConfig): BackInfra;
  withCache(name: string, config: StoreConfig): BackInfra;
  withCache(nameOrConfig: string | StoreConfig, maybeConfig?: StoreConfig): BackInfra {
    const [name, config] = instanceAndConfig(nameOrConfig, maybeConfig, 'withCache');
    return this.plus({ cache: this.withInstance('cache', this.drivers.cache, name, Drivers.cache(config.url)) });
  }

  /**
   * The external API the service consumes, observed and answered through WireMock. No transport discriminant, unlike
   * `front().withApi(...)`: a back end has only one transport.
   */
  withApi(config: { readonly baseUrl: string; readonly baseline?: MockBaseline }): BackInfra {
    if (this.declaredApi !== undefined) throw secondApiRefusal(this.declaredApi, config.baseUrl);
    const drivers = { ...this.drivers, http: Drivers.wiremock(config.baseUrl, { baseline: config.baseline }) };
    return new BackInfra(drivers, this.transport, this.applicationUrl, this.factories, config.baseUrl);
  }

  /**
   * A **message bus** — *observe* topics AND *publish* an event as a stimulus. The scheme of the URL
   * picks the engine: `kafka://` or `amqp://`. Unnamed, the default bus, the one events are published
   * on; named, the one a view designates with `bus: '<name>'`.
   */
  withBus(config: BusConfig): BackInfra;
  withBus(name: string, config: BusConfig): BackInfra;
  withBus(nameOrConfig: string | BusConfig, maybeConfig?: BusConfig): BackInfra {
    const [name, config] = instanceAndConfig(nameOrConfig, maybeConfig, 'withBus');
    if (this.drivers.bus?.[name] !== undefined) {
      const described = name === DEFAULT_INSTANCE ? 'The default bus' : `The bus "${name}"`;
      throw new Error(`${described} is declared twice in the infra: name the second one (back().withBus('<name>', { url })).`);
    }
    const bus = { bus: { ...this.drivers.bus, [name]: Drivers.bus(config) } };
    return name === DEFAULT_INSTANCE ? this.plus(bus, config.messageFactories) : this.plus(bus);
  }

  /**
   * The channel the service **pushes** on to its clients (family `push`): the suite connects as one of them,
   * observes what reaches it, and a view sends what a client asks. The transport is named, its options typed:
   * `'websocket'` (`ws://`), `'sse'` and `'socket.io'` (`http://`); a client of the project for any other.
   * `'websocket'` and `'socket.io'` let a view send, `'sse'` does not. On a back end, events go through the bus.
   */
  withPush<T extends PushTransport>(transport: T, config: PushTransports[T]): BackInfra;
  withPush(client: PushClient): BackInfra;
  withPush(transportOrClient: PushTransport | PushClient, config?: PushTransports[PushTransport]): BackInfra {
    const client = typeof transportOrClient === 'string' ? pushClientFor(transportOrClient, config!) : transportOrClient;
    return this.plus({ push: Drivers.push(client) });
  }

  activate(): void {
    useDrivers(this.drivers);
  }

  get sendRequest(): { readonly baseUrl: string } | SendRequest | undefined {
    return this.transport;
  }

  /** Where the application is, whether the library sends through it or through a custom `send`. */
  get baseUrl(): string | undefined {
    return this.applicationUrl;
  }

  /** The event transport — present once the default bus is wired (`.withBus`). */
  get publishEvent(): PublishEvent | undefined {
    const bus = this.drivers.bus?.[DEFAULT_INSTANCE];
    if (bus === undefined) return undefined;
    return ({ topic, message, key, headers }) => bus.publish(topic, message, key ?? null, headers);
  }

  /** The formats of the producers, declared on the default bus. */
  get messageFactories(): Readonly<Record<string, MessageFactory>> | undefined {
    return this.factories;
  }

  private plus(more: InjectedDrivers, factories = this.factories): BackInfra {
    return new BackInfra({ ...this.drivers, ...more }, this.transport, this.applicationUrl, factories, this.declaredApi);
  }

  // A name declared twice would silently drop the first instance, and a view would read the wrong base.
  private withInstance<D>(family: string, known: Instances<D> | undefined, name: string, driver: D): Instances<D> {
    const taken = known?.[name] !== undefined || (family !== 'cache' && this.databaseNamed(name));
    if (taken) {
      const described = name === DEFAULT_INSTANCE ? 'The default database' : `The ${family === 'cache' ? 'cache' : 'database'} "${name}"`;
      throw new Error(`${described} is declared twice in the infra: name the second one (back().with…('<name>', { url })).`);
    }
    return { ...known, [name]: driver };
  }

  private databaseNamed(name: string): boolean {
    return this.drivers.sql?.[name] !== undefined || this.drivers.document?.[name] !== undefined;
  }
}

function instanceAndConfig<C extends StoreConfig>(nameOrConfig: string | C, maybeConfig: C | undefined, gesture: string): [string, C] {
  if (typeof nameOrConfig !== 'string') return [DEFAULT_INSTANCE, nameOrConfig];
  if (maybeConfig === undefined) throw new Error(`No URL given for "${nameOrConfig}": back().${gesture}('${nameOrConfig}', { url }).`);
  return [nameOrConfig, maybeConfig];
}

/**
 * The infra builder of a back-end service:
 *
 * ```ts
 * export const infra = back({ baseUrl: process.env['API_BASE_URL'] })
 *   .withDatabase({ url: process.env['DATABASE_URL'] })
 *   .withApi({ baseUrl: process.env['MOCK_BASE_URL'] });
 * ```
 */
export function back(config?: BackConfig): BackInfra {
  return BackInfra.from(config);
}

function transportOf(config: BackConfig | undefined): { readonly baseUrl: string } | SendRequest | undefined {
  if (config?.send !== undefined) return config.send;
  return config?.baseUrl === undefined ? undefined : { baseUrl: config.baseUrl };
}

/** A second external API would silently replace the first: its mocks would answer no one. */
export function secondApiRefusal(first: string, second: string): Error {
  return new Error(
    `withApi is declared twice in the infra: ${first}, then ${second}. ` +
      'Declare withApi once, for the mock server the external APIs share. A backend that needs a mock server of its own, or a path of its own on the shared one, gets a mount point in semantic-cucumber.json (mocks.mountPoints).',
  );
}
