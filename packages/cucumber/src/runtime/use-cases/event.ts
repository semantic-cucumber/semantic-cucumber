import type { MessageFactoryName } from '../steps/named-slots';

/**
 * An event, declared once by its producer: its address, the topic and the event on the wire, the factory
 * that shapes it (the producer's format, declared where its channel is), and the partition key it is published with.
 * An action names it as its `message` entry; a step sends it through the `MessageDelivery` it is given.
 */
export interface MessageDefinition<Payload> {
  /** The bus it goes out on, a name the infra declares (`back().withBus('audit', …)`). Absent, the default one. */
  readonly bus?: string;
  readonly topic: string;
  /** The type on the wire and the label of the report. */
  readonly name: string;
  /** A name among the `messageFactories` of its channel; optional when the channel declares only one. */
  readonly factory?: MessageFactoryName;
  /**
   * Kafka keeps the order of messages within a partition only, and the key picks it: the real producer publishes
   * with its key. Without one, the message leaves without a key. RabbitMQ ignores it.
   */
  readonly key?: (payload: Payload) => string;
}

export class Message<Payload = unknown> {
  private constructor(
    readonly topic: string,
    readonly name: string,
    readonly factory: string | undefined,
    private readonly key: ((payload: Payload) => string) | undefined,
    readonly bus: string | undefined,
  ) {}

  static define<Payload>(definition: MessageDefinition<Payload>): Message<Payload> {
    const { topic, name } = definition as Partial<MessageDefinition<Payload>>;
    if (typeof name !== 'string' || name === '') throw withoutName(topic);
    if (typeof topic !== 'string' || topic === '') throw withoutTopic(name);
    return new Message(topic, name, definition.factory, definition.key, definition.bus);
  }

  keyOf(payload: Payload): string | undefined {
    return this.key?.(payload);
  }
}

function withoutTopic(name: string): Error {
  // night-review:start message-rename
  return new Error(`The message "${name}" does not say its topic: write Messages.create({ topic: '…', name: '${name}' }).`);
  // night-review:end
}

function withoutName(topic: string | undefined): Error {
  // night-review:start message-rename
  return new Error(`A message of the topic "${topic ?? '…'}" does not say its name: write Messages.create({ topic: '${topic ?? '…'}', name: '…' }).`);
  // night-review:end
}

const declared: Message[] = [];
const declarationListeners: Array<(event: Message) => void> = [];

/** The events declared so far: the channel checks the factory each one names when it is connected. */
export function declaredMessages(): readonly Message[] {
  return declared;
}

/** Called with each event declared from now on: one that loads after the channel is checked as it loads. */
export function onMessageDeclared(listener: (event: Message) => void): void {
  declarationListeners.push(listener);
}

/** For the tests, which must not leak into one another. */
export function forgetDeclaredMessages(): void {
  declared.length = 0;
}

/** The messages the application under test receives. */
export const Messages = {
  /**
   * Declares a message as its producer sends it. A use case names it as `message`, and `When.MessageReceived` delivers it.
   *
   * ```ts
   * const orderPaid = Messages.create<OrderPaid>({ topic: 'payments', name: 'OrderPaid' });
   * ```
   */
  create<Payload = unknown>(definition: MessageDefinition<Payload>): Message<Payload> {
    const event = Message.define(definition);
    for (const listener of declarationListeners) listener(event as Message);
    declared.push(event as Message);
    return event;
  },
};
