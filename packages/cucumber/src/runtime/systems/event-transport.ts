import { declaredEvents, onEventDeclared, forgetDeclaredEvents, type MessageEvent } from '../use-cases/event';
import type { MessageFactoryName } from '../steps/named-slots';
import { currentTraceparent } from '../../model/scenario-trace';

/**
 * Sending an event, at runtime. The library shapes the message with the factory of its channel and publishes it; the
 * project's infra transports it (`publish`), as `http-client` sends a request: `cucumber` never calls a driver.
 */

/** Transport-level metadata (Kafka headers…), kept out of the payload the SUT reads. */
export type MessageHeaders = Readonly<Record<string, string>>;

/**
 * The format of a producer: an object leaves as JSON, a string as UTF-8, bytes (`Uint8Array`) as they are,
 * so an Avro or Protobuf producer is one more factory.
 */
export type MessageFactory = (eventName: string, payload: unknown) => unknown;

export interface OutgoingMessage {
  readonly topic: string;
  readonly message: unknown;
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

export interface EventConfig {
  readonly publish: Publish;
  /** How the events reach the SUT (`'WebSocket'`), when known. */
  readonly channel?: string;
  readonly messageFactories: Readonly<Record<string, MessageFactory>>;
}

/** An event no declaration names, sent by its address: the generic mode, its key given as a value. */
export interface MessageAddress {
  readonly event: string;
  readonly topic: string;
  readonly factory?: MessageFactoryName;
  readonly key?: string;
}

/** What only a message triggers, or a request and a message: the use case of a `message` entry. */
export interface TriggeredByMessage<Payload> {
  readonly description: string;
  readonly message: MessageEvent<Payload>;
}

/**
 * What delivers events to the service under test, given first to a `When.EventReceived` callback: every handler of the
 * service reacts, and the scenario's `@use-case` tag names the one tested.
 */
export interface IncomingEvent {
  deliver<Payload>(event: MessageEvent<Payload>, payload: NoInfer<Payload>): Promise<void>;
  deliver(address: MessageAddress, payload: unknown): Promise<void>;
}

let transport: EventConfig | undefined;

onEventDeclared((event) => {
  if (transport !== undefined) refuseUnknownFactory(event, transport.messageFactories);
});

/** Told the name of each event about to be pushed to the system under test, and its channel when known. */
export type EventArrivalListener = (eventName: string, channel: string | undefined) => Promise<void>;

const arrivalListeners: EventArrivalListener[] = [];

/** Listens for each event about to be published — the front replay pictures its arrival there. */
export function beforeEventPublished(listener: EventArrivalListener): void {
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
export function useEvents(config: EventConfig): void {
  for (const event of declaredEvents()) refuseUnknownFactory(event, config.messageFactories);
  transport = config;
}

/** For the tests, which must not leak into one another. */
export function forgetEvents(): void {
  transport = undefined;
  arrivalListeners.length = 0;
  forgetDeclaredEvents();
}

/**
 * The incoming event of one `EventReceived`. It says whether the callback used it: a callback that delivers nothing
 * would leave the report naming no event. `beforeDeliver` may refuse an event before anything is published.
 */
export function incomingEventForReaction(beforeDeliver: (event: string) => void = () => {}): IncomingEvent & {
  readonly used: boolean;
  readonly received: readonly ReceivedMessage[];
} {
  let used = false;
  const received: ReceivedMessage[] = [];

  const publish = async (address: MessageAddress, payload: unknown): Promise<void> => {
    beforeDeliver(address.event);
    if (transport === undefined) throw notConfigured();
    const message = factoryFor(address.event, address.factory, transport.messageFactories)(address.event, payload);
    await announceArrival(address.event);
    await transport.publish({
      topic: address.topic,
      message,
      ...(address.key === undefined ? {} : { key: address.key }),
      headers: scenarioHeaders(),
    });
    received.push({ id: address.event, message, payload });
    used = true;
  };

  const deliver = (target: MessageEvent<unknown> | MessageAddress, payload: unknown): Promise<void> =>
    isMessageEvent(target) ? publish(addressOf(target, payload), payload) : publish(target, payload);

  return {
    get used() {
      return used;
    },
    get received() {
      return received;
    },
    deliver: deliver as IncomingEvent['deliver'],
  };
}

function isMessageEvent(target: MessageEvent<unknown> | MessageAddress): target is MessageEvent<unknown> {
  return typeof (target as MessageEvent<unknown>).keyOf === 'function';
}

function addressOf(event: MessageEvent<unknown>, payload: unknown): MessageAddress {
  const key = event.keyOf(payload);
  return {
    event: event.event,
    topic: event.topic,
    ...(event.factory === undefined ? {} : { factory: event.factory }),
    ...(key === undefined ? {} : { key }),
  };
}

function factoryFor(event: string, named: string | undefined, factories: EventConfig['messageFactories']): MessageFactory {
  const names = Object.keys(factories);
  if (names.length === 0) throw noFactory(event);
  if (named === undefined) {
    if (names.length === 1) return factories[names[0]!]!;
    throw factoryNotNamed(event, names);
  }
  const factory = factories[named];
  if (factory === undefined) throw unknownFactory(event, named, names);
  return factory;
}

// A channel without factories refuses at the first send: it says what to declare there.
function refuseUnknownFactory(event: MessageEvent, factories: EventConfig['messageFactories']): void {
  const names = Object.keys(factories);
  if (event.factory !== undefined && names.length > 0 && factories[event.factory] === undefined) {
    throw unknownFactory(event.event, event.factory, names);
  }
}

function noFactory(event: string): Error {
  return new Error(
    `No message factory declared: the event "${event}" cannot be shaped. Declare messageFactories where its channel is declared, ` +
      'e.g. back().withBus({ url, messageFactories: { json: (eventName, payload) => ({ type: eventName, payload }) } }).',
  );
}

function factoryNotNamed(event: string, names: readonly string[]): Error {
  return new Error(
    `The event "${event}" names no message factory, and its channel declares several (${names.join(', ')}): write factory: '<name>' in its declaration.`,
  );
}

function unknownFactory(event: string, named: string, names: readonly string[]): Error {
  return new Error(`The event "${event}" names the message factory "${named}", which its channel does not declare: declared are ${names.join(', ')}.`);
}

function notConfigured(): Error {
  return new Error(
    'No event transport connected: call initSemantics({ infra }) with an infra that publishes events, e.g. back().withBus({ url, messageFactories }). ' +
      'The event cannot be published without it.',
  );
}
