import type { Adapters } from '../adapters';
import type { MessageFactory } from '../bus/bus-config';
import type { PushClient } from '../push/push-client';
import { pageSocketClient } from '../push/transports/page-socket.client';
import type { FrameConvention } from '../push/transports/frame-codec';
import { secondApiRefusal, secondPushRefusal, type PublishMessage } from './back';
import { useDrivers } from './driver-registry';
import { Drivers, type MockBaseline } from './drivers';
import { defaultBrowserClient } from './playwright-loader';

export type BrowserSurface = Adapters.BrowserSurface;

/** What `front()` takes to build the Playwright client itself, from the `@semantic-cucumber/playwright` package. */
export interface PlaywrightBrowserClientConfig {
  readonly baseUrl?: string;
  readonly headless?: boolean;
  /** Captures DOM keyframes for the report's replay. Off by default: it costs a DOM snapshot per gesture. */
  readonly replay?: boolean;
  /** The browser's language (`fr-FR`), as Playwright names it; the machine's otherwise. */
  readonly locale?: string;
  /** The browser's time zone (`Europe/Paris`), as Playwright names it; the machine's otherwise. */
  readonly timezoneId?: string;
}

type MessageFactories = Readonly<Record<string, MessageFactory>>;

/** The channel the suite pushes into the page on, and the formats it shapes its messages with. */
interface PushChannel {
  readonly publish: PublishMessage;
  readonly messageFactories: MessageFactories;
  readonly channel: string | undefined;
  /** What the page sends on it, when the library intercepts the socket. */
  readonly pageSends?: PushClient;
}

type WebSocketPushConfig = { readonly url: string; readonly messageFactories: MessageFactories } & FrameConvention;

export interface MessageToPageClientShape {
  sendMessageToPage(topic: string, message: unknown): Promise<void>;
  /** How the messages sent reach the app (`'WebSocket'`, `'SSE'`) — the report names it. */
  readonly pushChannel?: string;
  /** What the page sends on that channel, for a client that sees it there: the edge does not. */
  readonly pageSends?: PushClient;
}

export type MessageToPageClient = Adapters.MessageToPageClient;

function awaitsCallsTo(client: unknown): client is { awaitCallsTo(mockBaseUrls: readonly string[]): void } {
  return typeof (client as { awaitCallsTo?: unknown }).awaitCallsTo === 'function';
}

function canSendMessagesToPage(client: unknown): client is MessageToPageClient {
  return typeof (client as Partial<MessageToPageClient>).sendMessageToPage === 'function';
}

type ApiTransport = 'interception' | { readonly mockUrl: string; readonly baseline?: MockBaseline };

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
   * itself (`sendMessageToPage`), for a socket the edge cannot intercept.
   *
   * On an intercepted socket, a `Systems.PushChannel` view observes what the page sends, its subject read from
   * `subjectField` (`type` by default) or a `codec`, as on the back.
   */
  withPush(transport: 'websocket', config: WebSocketPushConfig): FrontInfra<C>;
  withPush(transport: 'client', config: { readonly messageFactories: MessageFactories }): FrontInfra<C>;
  withPush(transport: 'websocket' | 'client', config: WebSocketPushConfig | { readonly messageFactories: MessageFactories }): FrontInfra<C> {
    if (this.push !== undefined) throw secondPushRefusal();
    return new FrontInfra(this.client, this.pushChannel(transport, config), this.api);
  }

  private pushChannel(transport: 'websocket' | 'client', config: WebSocketPushConfig | { readonly messageFactories: MessageFactories }): PushChannel {
    const { messageFactories } = config;
    if (transport === 'websocket') return this.interceptedSocket(config as WebSocketPushConfig);
    const client = this.client;
    if (!canSendMessagesToPage(client)) throw cannotPush();
    return { publish: ({ topic, body }) => client.sendMessageToPage(topic, body), messageFactories, channel: client.pushChannel, pageSends: client.pageSends };
  }

  // One interception of the socket serves both ways: a second route on the same URL would hide the first.
  private interceptedSocket({ url, messageFactories, subjectField, codec }: WebSocketPushConfig): PushChannel {
    const socket = this.client.routeWebSocket(url);
    const convention: FrameConvention = codec === undefined ? { subjectField } : { codec };
    return {
      publish: ({ body }) => socket.send(typeof body === 'string' ? body : JSON.stringify(body)),
      messageFactories,
      channel: 'WebSocket',
      pageSends: pageSocketClient(socket, convention),
    };
  }

  /**
   * No default, unlike the back: a front has two transports, so it must name one. `'interception'` intercepts
   * at the edge; `{ mockUrl, baseline? }` targets a real WireMock server the app actually calls. Without it, no `http`
   * driver.
   */
  withExternalApis(transport: 'interception'): FrontInfra<C>;
  withExternalApis(transport: { readonly mockUrl: string; readonly baseline?: MockBaseline }): FrontInfra<C>;
  withExternalApis(transport: ApiTransport): FrontInfra<C> {
    if (this.api !== undefined) throw secondApiRefusal(describedApi(this.api), describedApi(transport));
    return new FrontInfra(this.client, this.push, transport);
  }

  /** @internal — the library's wiring, as the three members below. */
  activate(): void {
    if (this.api !== undefined && this.api !== 'interception' && awaitsCallsTo(this.client)) this.client.awaitCallsTo([this.api.mockUrl]);
    const browser = Drivers.browser(this.client);
    const http =
      this.api === 'interception'
        ? Drivers.browserApi(this.client)
        : this.api !== undefined
          ? Drivers.wiremock(this.api.mockUrl, { baseline: this.api.baseline })
          : undefined;
    const push = this.push?.pageSends === undefined ? undefined : Drivers.push(this.push.pageSends);
    useDrivers({ browser, ...(http === undefined ? {} : { http }), ...(push === undefined ? {} : { push }) });
  }

  /** @internal — the transport of the events, once `.withPush` declares the channel. */
  get publishMessage(): PublishMessage | undefined {
    return this.push?.publish;
  }

  /** @internal — how the events published reach the app, when known: interception is on a WebSocket; a client says its own. */
  get eventChannel(): string | undefined {
    return this.push?.channel;
  }

  /** @internal — the formats of the producers, declared on the push channel. */
  get messageFactories(): MessageFactories | undefined {
    return this.push?.messageFactories;
  }
}

/**
 * ```ts
 * export const infra = front({ baseUrl, headless }).withExternalApis('interception').withPush('websocket', { url: '**\/live', messageFactories });
 * // a front that owns its client subclass and calls a real WireMock:
 * export const ownClientInfra = front({ client: new ShopBrowserClient(baseUrl) }).withExternalApis({ mockUrl });
 * ```
 */
export function front<C extends BrowserSurface>(config: { readonly client: C }): FrontInfra<C>;
export function front(config?: PlaywrightBrowserClientConfig): FrontInfra<BrowserSurface>;
export function front(config?: { readonly client: BrowserSurface } | PlaywrightBrowserClientConfig): FrontInfra<BrowserSurface> {
  if (config !== undefined && 'client' in config) return FrontInfra.from(config.client);
  return FrontInfra.from(defaultBrowserClient(config));
}

function cannotPush(): Error {
  return new Error(
    ".withPush('client') needs a client that pushes into the page. Give it sendMessageToPage(topic, message), or intercept the page's socket with .withPush('websocket', { url, messageFactories }).",
  );
}

function describedApi(transport: ApiTransport): string {
  return transport === 'interception' ? "'interception'" : transport.mockUrl;
}
