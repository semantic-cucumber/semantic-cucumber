import type { HttpConfig, Send } from './http-client';
import type { MessageFactory } from '@semantic-cucumber/system';
import type { EventConfig, MessageChannel, Publish } from './event-transport';

export interface NamedBusTransport {
  readonly publishMessage: Publish;
  readonly messageFactories?: Readonly<Record<string, MessageFactory>>;
}

export interface TransportsConfig {
  readonly publishMessage?: Publish;
  /** The buses the project named, each with its own factories: a message naming one goes out there. */
  readonly namedBuses?: Readonly<Record<string, NamedBusTransport>>;
  /** The formats of the producers, declared where the channel is (`withBus`, `withPush`). */
  readonly messageFactories?: Readonly<Record<string, MessageFactory>>;
  /** How the events reach the SUT — `'WebSocket'` — when the transport knows it: the report names it. */
  readonly eventChannel?: string;
  /** A `send` function, or the `{ baseUrl }` shortcut with the default send, since most corpora only give a URL. */
  readonly sendRequest?: Send | { readonly baseUrl: string };
  /** Where the application is, given next to a custom `send` too: what tells its calls from the others. */
  readonly baseUrl?: string;
  readonly timezoneHeader?: string;
}

/** Turns the transports an infra carries into the internal `useHttp`/`useMessageTransport` configs. Pure. */
export function resolveTransports(transports: TransportsConfig | undefined): { http?: HttpConfig; events?: EventConfig } {
  const resolved: { http?: HttpConfig; events?: EventConfig } = {};

  const sendRequest = transports?.sendRequest;
  if (sendRequest !== undefined) {
    const sent =
      typeof sendRequest === 'function'
        ? { send: sendRequest, ...(transports?.baseUrl === undefined ? {} : { baseUrl: transports.baseUrl }) }
        : { baseUrl: sendRequest.baseUrl };
    resolved.http = { ...sent, ...(transports?.timezoneHeader === undefined ? {} : { timezoneHeader: transports.timezoneHeader }) };
  }

  const events = eventsOf(transports);
  if (events !== undefined) resolved.events = events;

  return resolved;
}

function eventsOf(transports: TransportsConfig | undefined): EventConfig | undefined {
  const publishMessage = transports?.publishMessage;
  const namedBuses = Object.entries(transports?.namedBuses ?? {});
  if (publishMessage === undefined && namedBuses.length === 0) return undefined;
  return {
    ...(publishMessage === undefined ? {} : { publish: publishMessage }),
    ...(transports?.eventChannel !== undefined ? { channel: transports.eventChannel } : {}),
    messageFactories: transports?.messageFactories ?? {},
    ...(namedBuses.length === 0 ? {} : { namedBuses: Object.fromEntries(namedBuses.map(([name, bus]) => [name, channelFor(bus)])) }),
  };
}

function channelFor({ publishMessage, messageFactories }: NamedBusTransport): MessageChannel {
  return { publish: publishMessage, messageFactories: messageFactories ?? {} };
}
