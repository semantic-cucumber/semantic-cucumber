import type { MessageFactoryName } from '../steps/named-slots';

/**
 * An event, declared once by its producer: its address, the topic and the event on the wire, the factory
 * that shapes it (the producer's format, declared where its channel is), and the partition key it is published with.
 * An action names it as its `message` entry; a step sends it through the `IncomingEvent` it is given.
 */
export interface MessageEventDefinition<Payload> {
  readonly topic: string;
  /** The type on the wire and the label of the report. */
  readonly event: string;
  /** A name among the `messageFactories` of its channel; optional when the channel declares only one. */
  readonly factory?: MessageFactoryName;
  /**
   * Kafka keeps the order of messages within a partition only, and the key picks it: the real producer publishes
   * with its key. Without one, the message leaves without a key. RabbitMQ ignores it.
   */
  readonly key?: (payload: Payload) => string;
}

export class MessageEvent<Payload = unknown> {
  private constructor(
    readonly topic: string,
    readonly event: string,
    readonly factory: string | undefined,
    private readonly key: ((payload: Payload) => string) | undefined,
  ) {}

  static define<Payload>(definition: MessageEventDefinition<Payload>): MessageEvent<Payload> {
    const { topic, event } = definition as Partial<MessageEventDefinition<Payload>>;
    if (typeof event !== 'string' || event === '') throw withoutEvent(topic);
    if (typeof topic !== 'string' || topic === '') throw withoutTopic(event);
    return new MessageEvent(topic, event, definition.factory, definition.key);
  }

  keyOf(payload: Payload): string | undefined {
    return this.key?.(payload);
  }
}

function withoutTopic(event: string): Error {
  return new Error(`The event "${event}" does not say its topic: write Events.message({ topic: '…', event: '${event}' }).`);
}

function withoutEvent(topic: string | undefined): Error {
  return new Error(`An event of the topic "${topic ?? '…'}" does not say its event: write Events.message({ topic: '${topic ?? '…'}', event: '…' }).`);
}

const declared: MessageEvent[] = [];
const declarationListeners: Array<(event: MessageEvent) => void> = [];

/** The events declared so far: the channel checks the factory each one names when it is connected. */
export function declaredEvents(): readonly MessageEvent[] {
  return declared;
}

/** Called with each event declared from now on: one that loads after the channel is checked as it loads. */
export function onEventDeclared(listener: (event: MessageEvent) => void): void {
  declarationListeners.push(listener);
}

/** For the tests, which must not leak into one another. */
export function forgetDeclaredEvents(): void {
  declared.length = 0;
}

export const Events = {
  message<Payload = unknown>(definition: MessageEventDefinition<Payload>): MessageEvent<Payload> {
    const event = MessageEvent.define(definition);
    for (const listener of declarationListeners) listener(event as MessageEvent);
    declared.push(event as MessageEvent);
    return event;
  },
};
