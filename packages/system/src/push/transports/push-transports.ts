import type { FrameConvention } from './frame-codec';
import { nativeWebSocketClient } from './native-websocket.client';
import type { PushClient } from '../push-client';
import { socketIoClient } from './socket-io.client';
import { serverSentEventsClient } from './sse.client';

/** Sent when the channel opens: a token as bearer. */
type Headers = Readonly<Record<string, string>>;

/** A WebSocket, `ws://` or `wss://`. */
export type WebSocketPush = {
  readonly url: string;
  /** Offered in order: a browser cannot set a header on a WebSocket, so a token often travels as a protocol. */
  readonly protocols?: readonly string[];
  readonly headers?: Headers;
} & FrameConvention;

/** A stream of Server-Sent Events, `http://` or `https://`: the event line names the message. */
export type ServerSentEventsPush = { readonly url: string; readonly headers?: Headers } & FrameConvention;

/** What socket.io sends as `handshake.auth`: given as is, or asked again at each connection for a token of the moment. */
export type SocketIoAuth = Readonly<Record<string, unknown>> | (() => Readonly<Record<string, unknown>> | Promise<Readonly<Record<string, unknown>>>);

/** A socket.io server, `http://` or `https://`: it names its messages itself. */
export interface SocketIoPush {
  readonly url: string;
  readonly headers?: Headers;
  readonly auth?: SocketIoAuth;
}

/** The transports the library opens itself, by the name a project gives them in `withPush`. */
export interface PushTransports {
  readonly websocket: WebSocketPush;
  readonly sse: ServerSentEventsPush;
  readonly 'socket.io': SocketIoPush;
}

export type PushTransport = keyof PushTransports;

/** The client the library provides for a transport, once its URL is one the transport speaks. */
export function pushClientFor<T extends PushTransport>(transport: T, config: PushTransports[T]): PushClient {
  if (transport === 'websocket') return nativeWebSocketClient(requireScheme(config.url, /^wss?:\/\//, 'WebSocket', 'ws:// or wss://'), config as WebSocketPush);
  if (transport === 'sse') {
    return serverSentEventsClient(requireScheme(config.url, /^https?:\/\//, 'Server-Sent Events', 'http:// or https://'), config as ServerSentEventsPush);
  }
  return socketIoClient(requireScheme(config.url, /^https?:\/\//, 'socket.io', 'http:// or https://, the address of the server'), config);
}

function requireScheme(url: string, scheme: RegExp, transport: string, expected: string): string {
  if (!scheme.test(url)) throw new Error(`"${url}" is no ${transport} address: use ${expected}.`);
  return url;
}
