import { Drivers, type BrowserClient, type BrowserNetwork, type FrameConvention, type MessageFactory, type MockBaseline, type PublishEvent, type PushClient, useDrivers } from '@semantic-cucumber/system';
import { pageSocketClient, secondApiRefusal } from '@semantic-cucumber/system/internal';
import { PlaywrightBrowserClient, type PlaywrightBrowserClientConfig } from './playwright-browser-client';

export type BrowserSurface = BrowserClient & BrowserNetwork;

type MessageFactories = Readonly<Record<string, MessageFactory>>;

/** The channel the suite pushes into the page on, and the formats it shapes its messages with. */
interface PushChannel {
  readonly publish: PublishEvent;
  readonly messageFactories: MessageFactories;
  readonly channel: string | undefined;
  /** What the page sends on it, when the library intercepts the socket. */
  readonly pageSends?: PushClient;
}

type WebSocketPushConfig = { readonly url: string; readonly messageFactories: MessageFactories } & FrameConvention;

/**
 * For a front whose socket cannot be intercepted at the edge (`io(url)` towards a host that does not speak WebSocket):
 * its client subclass pushes into the page itself, declared by `.withPush('client', { messageFactories })`.
 */
export interface EventPushingClient {
  pushEvent(topic: string, message: unknown): Promise<void>;
  /** How the pushed events reach the app (`'WebSocket'`, `'SSE'`) — the report names it. */
  readonly pushChannel?: string;
  /** What the page sends on that channel, for a client that sees it there: the edge does not. */
  readonly pageSends?: PushClient;
}

function awaitsCallsTo(client: unknown): client is { awaitCallsTo(mockBaseUrls: readonly string[]): void } {
  return typeof (client as { awaitCallsTo?: unknown }).awaitCallsTo === 'function';
}

function canPushEvents(client: unknown): client is EventPushingClient {
  return typeof (client as Partial<EventPushingClient>).pushEvent === 'function';
}

type ApiTransport = 'interception' | { readonly baseUrl: string; readonly baseline?: MockBaseline };

/**
 * A pure builder. Generic on the client type so that `infra.client` keeps a subclass's own methods.
 */
export class FrontInfra<C extends BrowserSurface> {
  private constructor(
    readonly client: C,
    private readonly push: PushChannel | undefined,
    private readonly api: ApiTransport | undefined,
  ) {}

  /** @internal — use `front(...)`. */
  static from<C extends BrowserSurface>(client: C): FrontInfra<C> {
    return new FrontInfra(client, undefined, undefined);
  }

  /**
   * The channel the page's server **pushes** on, the suite playing the server, and the formats of the
   * messages it pushes. `'websocket'`: the page's own socket intercepted at the edge, the one transport the
   * browser lets the library intercept, `url` a glob of the socket's URL. `'client'`: the client pushes into the page
   * itself (`pushEvent`), for a socket the edge cannot intercept.
   *
   * On an intercepted socket, a `Systems.PushChannel` view observes what the page sends, its subject read from
   * `subjectField` (`type` by default) or a `codec`, as on the back.
   */
  withPush(transport: 'websocket', config: WebSocketPushConfig): FrontInfra<C>;
  withPush(transport: 'client', config: { readonly messageFactories: MessageFactories }): FrontInfra<C>;
  withPush(transport: 'websocket' | 'client', config: WebSocketPushConfig | { readonly messageFactories: MessageFactories }): FrontInfra<C> {
    return new FrontInfra(this.client, this.pushChannel(transport, config), this.api);
  }

  private pushChannel(transport: 'websocket' | 'client', config: WebSocketPushConfig | { readonly messageFactories: MessageFactories }): PushChannel {
    const { messageFactories } = config;
    if (transport === 'websocket') return this.interceptedSocket(config as WebSocketPushConfig);
    const client = this.client;
    if (!canPushEvents(client)) throw cannotPush();
    return { publish: ({ topic, message }) => client.pushEvent(topic, message), messageFactories, channel: client.pushChannel, pageSends: client.pageSends };
  }

  // One interception of the socket serves both ways: a second route on the same URL would hide the first.
  private interceptedSocket({ url, messageFactories, subjectField, codec }: WebSocketPushConfig): PushChannel {
    const socket = this.client.routeWebSocket(url);
    const convention: FrameConvention = codec === undefined ? { subjectField } : { codec };
    return {
      publish: ({ message }) => socket.send(typeof message === 'string' ? message : JSON.stringify(message)),
      messageFactories,
      channel: 'WebSocket',
      pageSends: pageSocketClient(socket, convention),
    };
  }

  /**
   * No default, unlike the back: a front has two transports, so it must name one. `'interception'` intercepts
   * at the edge; `{ baseUrl, baseline? }` targets a real WireMock server the app actually calls. Without it, no `http`
   * driver.
   */
  withApi(transport: 'interception'): FrontInfra<C>;
  withApi(transport: { readonly baseUrl: string; readonly baseline?: MockBaseline }): FrontInfra<C>;
  withApi(transport: ApiTransport): FrontInfra<C> {
    if (this.api !== undefined) throw secondApiRefusal(describedApi(this.api), describedApi(transport));
    return new FrontInfra(this.client, this.push, transport);
  }

  activate(): void {
    if (this.api !== undefined && this.api !== 'interception' && awaitsCallsTo(this.client)) this.client.awaitCallsTo([this.api.baseUrl]);
    const browser = Drivers.browser(this.client);
    const http =
      this.api === 'interception'
        ? Drivers.browserApi(this.client)
        : this.api !== undefined
          ? Drivers.wiremock(this.api.baseUrl, { baseline: this.api.baseline })
          : undefined;
    const push = this.push?.pageSends === undefined ? undefined : Drivers.push(this.push.pageSends);
    useDrivers({ browser, ...(http === undefined ? {} : { http }), ...(push === undefined ? {} : { push }) });
  }

  /** The transport of the events, once `.withPush` declares the channel. */
  get publishEvent(): PublishEvent | undefined {
    return this.push?.publish;
  }

  /** How the events published reach the app, when known: interception is on a WebSocket; a client says its own. */
  get eventChannel(): string | undefined {
    return this.push?.channel;
  }

  /** The formats of the producers, declared on the push channel. */
  get messageFactories(): MessageFactories | undefined {
    return this.push?.messageFactories;
  }
}

/**
 * ```ts
 * export const infra = front({ baseUrl, headless }).withApi('interception').withPush('websocket', { url: '**\/live' });
 * // a front that owns its client subclass and calls a real WireMock:
 * export const infra = front({ client: new ShopBrowserClient(...) }).withApi({ baseUrl: mockUrl });
 * ```
 */
export function front<C extends BrowserSurface>(config: { readonly client: C }): FrontInfra<C>;
export function front(config?: PlaywrightBrowserClientConfig): FrontInfra<PlaywrightBrowserClient>;
export function front(
  config?: { readonly client: BrowserSurface } | PlaywrightBrowserClientConfig,
): FrontInfra<BrowserSurface> {
  if (config !== undefined && 'client' in config) return FrontInfra.from(config.client);
  return FrontInfra.from(new PlaywrightBrowserClient(config));
}

function cannotPush(): Error {
  return new Error(
    ".withPush('client') needs a client that pushes into the page: give it pushEvent(topic, message), or intercept the page's socket with .withPush('websocket', { url }).",
  );
}

function describedApi(transport: ApiTransport): string {
  return transport === 'interception' ? "'interception'" : transport.baseUrl;
}
