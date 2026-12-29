import { declaredMessages, onMessageDeclared, forgetDeclaredMessages, type Message } from '../use-cases/event';
import type { MessageFactoryName } from '../steps/named-slots';
import { currentTraceparent } from '../../model/scenario-trace';
import type { MessageFactory } from '@semantic-cucumber/system';

/**
 * Sending an event, at runtime. The library shapes the message with the factory of its channel and publishes it; the
 * project's infra transports it (`publish`), as `http-client` sends a request: `cucumber` never calls a driver.
 */

/** Transport-level metadata (Kafka headers…), kept out of the payload the SUT reads. */
export type MessageHeaders = Readonly<Record<string, string>>;

export interface OutgoingMessage {
  readonly topic: string;
  readonly body: unknown;
  readonly key?: string;
  readonly headers: MessageHeaders;
}

/** What the infra plugs in: publishes a message on its channel. */
export type Publish = (message: OutgoingMessage) => Promise<void>;

/** A message the scenario sent, kept for the report under the event it is. */
export interface ReceivedMessage {
  readonly id: string;
  readonly message: unknown;
  /** What the step gave `deliver`, before the project's message factory wrapped it: the event's content. */
  readonly payload: unknown;
}

/** Where messages go out, and the formats of the producers that write there. */
export interface MessageChannel {
  readonly publish: Publish;
  readonly messageFactories: Readonly<Record<string, MessageFactory>>;
}

export interface EventConfig {
  /** The default channel, absent from an infra that only names its buses. */
  readonly publish?: Publish;
  /** How the events reach the SUT (`'WebSocket'`), when known. */
  readonly channel?: string;
  readonly messageFactories: Readonly<Record<string, MessageFactory>>;
  readonly namedBuses?: Readonly<Record<string, MessageChannel>>;
}

/** An event no declaration names, sent by its address: the generic mode, its key given as a value. */
export interface MessageAddress {
  readonly bus?: string;
  readonly name: string;
  readonly topic: string;
  readonly factory?: MessageFactoryName;
  readonly key?: string;
}

/** What only a message triggers, or a request and a message: the use case of a `message` entry. */
export interface TriggeredByMessage<Payload> {
  readonly description: string;
  readonly message: Message<Payload>;
}

/**
 * What delivers events to the service under test, given first to a `When.MessageReceived` callback: every handler of the
 * service reacts, and the scenario's `@use-case` tag names the one tested.
 */
export interface MessageDelivery {
  deliver<Payload>(event: Message<Payload>, payload: NoInfer<Payload>): Promise<void>;
  deliver(address: MessageAddress, payload: unknown): Promise<void>;
}

let transport: EventConfig | undefined;

onMessageDeclared((event) => {
  if (transport !== undefined) refuseUnsendable(event, transport);
});

/** Told the name of each event about to be pushed to the system under test, and its channel when known. */
export type EventArrivalListener = (eventName: string, channel: string | undefined) => Promise<void>;

const arrivalListeners: EventArrivalListener[] = [];

/** Listens for each event about to be published — the front replay pictures its arrival there. */
export function beforeMessagePublished(listener: EventArrivalListener): void {
  arrivalListeners.push(listener);
}

// Listening is a bonus, never part of the test: a listener that fails leaves the event to be sent.
async function announceArrival(eventName: string): Promise<void> {
  for (const listener of arrivalListeners) await listener(eventName, transport?.channel).catch(() => undefined);
}

/** Correlates the consumed event to the scenario's trace, like `traceparent` on HTTP. */
function scenarioHeaders(): MessageHeaders {
  const traceparent = currentTraceparent();
  return traceparent === undefined ? {} : { traceparent };
}

/** Plugs in the channel of the events, from `initSemantics({ infra })`; the events declared so far are checked. */
export function useMessageTransport(config: EventConfig): void {
  for (const event of declaredMessages()) refuseUnsendable(event, config);
  transport = config;
}

/** For the tests, which must not leak into one another. */
export function forgetEvents(): void {
  transport = undefined;
  arrivalListeners.length = 0;
  forgetDeclaredMessages();
}

/**
 * The incoming event of one `MessageReceived`. It says whether the callback used it: a callback that delivers nothing
 * would leave the report naming no event. `beforeDeliver` may refuse an event before anything is published.
 */
export function incomingEventForReaction(beforeDeliver: (event: string) => void = () => {}): MessageDelivery & {
  readonly used: boolean;
  readonly received: readonly ReceivedMessage[];
} {
  let used = false;
  const received: ReceivedMessage[] = [];

  const publish = async (address: MessageAddress, payload: unknown): Promise<void> => {
    // A file no type checks still writes an address its own way.
    if (typeof address.name !== 'string' || address.name === '') throw addressWithoutName(address.topic);
    beforeDeliver(address.name);
    if (transport === undefined) throw notConfigured();
    const channel = channelOf(transport, address.name, address.bus);
    const message = factoryFor(address, channel.messageFactories)(address.name, payload);
    await announceArrival(address.name);
    await channel.publish({
      topic: address.topic,
      body: message,
      ...(address.key === undefined ? {} : { key: address.key }),
      headers: scenarioHeaders(),
    });
    received.push({ id: address.name, message, payload });
    used = true;
  };

  const deliver = (target: Message<unknown> | MessageAddress, payload: unknown): Promise<void> =>
    isDeclaredMessage(target) ? publish(addressOf(target, payload), payload) : publish(target, payload);

  return {
    get used() {
      return used;
    },
    get received() {
      return received;
    },
    deliver: deliver as MessageDelivery['deliver'],
  };
}

function isDeclaredMessage(target: Message<unknown> | MessageAddress): target is Message<unknown> {
  return typeof (target as Message<unknown>).keyOf === 'function';
}

function addressOf(event: Message<unknown>, payload: unknown): MessageAddress {
  const key = event.keyOf(payload);
  return {
    name: event.name,
    topic: event.topic,
    ...(event.bus === undefined ? {} : { bus: event.bus }),
    ...(event.factory === undefined ? {} : { factory: event.factory }),
    ...(key === undefined ? {} : { key }),
  };
}

function channelOf(config: EventConfig, event: string, bus: string | undefined): MessageChannel {
  if (bus !== undefined) return namedChannel(config, event, bus);
  if (config.publish === undefined) throw noDefaultBus(event, Object.keys(config.namedBuses ?? {}));
  return { publish: config.publish, messageFactories: config.messageFactories };
}

function namedChannel(config: EventConfig, event: string, bus: string): MessageChannel {
  const buses = config.namedBuses ?? {};
  if (!Object.hasOwn(buses, bus)) throw unknownBus(event, bus, Object.keys(buses));
  return buses[bus]!;
}

function factoryFor({ name: event, factory: named, bus }: MessageAddress, factories: EventConfig['messageFactories']): MessageFactory {
  const names = Object.keys(factories);
  if (names.length === 0) throw noFactory(event, bus);
  if (named === undefined) {
    if (names.length === 1) return factories[names[0]!]!;
    throw factoryNotNamed(event, names);
  }
  const factory = factories[named];
  if (factory === undefined) throw unknownFactory(event, named, names);
  return factory;
}

// A channel without factories refuses at the first send: it says what to declare there.
function refuseUnsendable(event: Message, config: EventConfig): void {
  const factories = event.bus === undefined ? config.messageFactories : namedChannel(config, event.name, event.bus).messageFactories;
  const names = Object.keys(factories);
  if (event.factory !== undefined && names.length > 0 && factories[event.factory] === undefined) {
    throw unknownFactory(event.name, event.factory, names);
  }
}

function addressWithoutName(topic: string): Error {
  return new Error(`A message of the topic "${topic}" delivered by its address says no name: write deliver({ topic: '${topic}', name: '…' }, payload).`);
}

function unknownBus(event: string, bus: string, declared: readonly string[]): Error {
  const known = declared.length === 0 ? 'it names no bus' : `declared are ${declared.join(', ')}`;
  return new Error(`The message "${event}" names the bus "${bus}", which the infra does not declare: ${known}.`);
}

function noDefaultBus(event: string, declared: readonly string[]): Error {
  return new Error(`The message "${event}" names no bus, and the infra has no default bus: write bus: '${declared[0] ?? '<name>'}' in its declaration.`);
}

function noFactory(event: string, bus: string | undefined): Error {
  const named = bus === undefined ? '' : `'${bus}', `;
  return new Error(
    // night-review:start message-rename
    `No message factory declared: the message "${event}" cannot be shaped. Declare messageFactories where its channel is declared, ` +
      `e.g. back().withBus(${named}{ url, messageFactories: { json: (messageName, payload) => ({ type: messageName, payload }) } }).`,
    // night-review:end
  );
}

function factoryNotNamed(event: string, names: readonly string[]): Error {
  return new Error(
    // night-review:start message-rename
    `The message "${event}" names no message factory, and its channel declares several (${names.join(', ')}): write factory: '<name>' in its declaration.`,
    // night-review:end
  );
}

function unknownFactory(event: string, named: string, names: readonly string[]): Error {
  // night-review:start message-rename
  return new Error(`The message "${event}" names the message factory "${named}", which its channel does not declare: declared are ${names.join(', ')}.`);
  // night-review:end
}

function notConfigured(): Error {
  return new Error(
    // night-review:start message-rename
    'No message transport connected. Call initSemantics({ infra }) with an infra that publishes messages, e.g. back().withBus({ url, messageFactories }). ' +
      'The message cannot be published without it.',
    // night-review:end
  );
}
