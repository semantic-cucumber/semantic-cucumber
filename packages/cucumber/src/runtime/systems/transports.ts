import type { HttpConfig, Send } from './http-client';
import type { EventConfig, MessageFactory, Publish } from './event-transport';

export interface TransportsConfig {
  readonly publishEvent?: Publish;
  /** The formats of the producers, declared where the channel is (`withBus`, `withPush`). */
  readonly messageFactories?: Readonly<Record<string, MessageFactory>>;
  /** How the events reach the SUT — `'WebSocket'` — when the transport knows it: the report names it. */
  readonly eventChannel?: string;
  /** A `send` function, or the `{ baseUrl }` shortcut with the default send, since most corpora only give a URL. */
  readonly sendRequest?: Send | { readonly baseUrl: string };
  /** Where the application is, given next to a custom `send` too: what tells its calls from the others. */
  readonly baseUrl?: string;
}

/** Turns the transports an infra carries into the internal `useHttp`/`useEvents` configs. Pure. */
export function resolveTransports(transports: TransportsConfig | undefined): { http?: HttpConfig; events?: EventConfig } {
  const resolved: { http?: HttpConfig; events?: EventConfig } = {};

  const sendRequest = transports?.sendRequest;
  if (sendRequest !== undefined) {
    resolved.http =
      typeof sendRequest === 'function'
        ? { send: sendRequest, ...(transports?.baseUrl === undefined ? {} : { baseUrl: transports.baseUrl }) }
        : { baseUrl: sendRequest.baseUrl };
  }

  const publishEvent = transports?.publishEvent;
  if (publishEvent !== undefined) {
    resolved.events = {
      publish: publishEvent,
      ...(transports?.eventChannel !== undefined ? { channel: transports.eventChannel } : {}),
      messageFactories: transports?.messageFactories ?? {},
    };
  }

  return resolved;
}
