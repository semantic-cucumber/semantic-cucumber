import type { Adapters } from '../adapters';
export interface BusConfigShape {
  readonly url: string;
  /** Prepended to every business topic — `staging.shop` + `orders`. */
  readonly topicPrefix?: string;
  /** AMQP: the exchange the service publishes to (default `amq.topic`). */
  readonly exchange?: string;
  /** Kafka: the test consumer's group (default: a fresh one per run). */
  readonly groupId?: string;
  /** Kafka: the client id of the test consumer and producer. */
  readonly clientId?: string;
  /**
   * The formats of the producers whose events the suite publishes, by name: `(messageName, payload) => message`.
   * An object leaves as JSON, a string as UTF-8, bytes as they are. Read for the messages that go out on this bus.
   */
  readonly messageFactories?: Readonly<Record<string, MessageFactory>>;
}

export type BusConfig = Adapters.BusConfig;

/**
 * Shapes the message of an event from its type and its payload, the format of its producer. An object leaves as JSON,
 * a string as UTF-8, bytes (`Uint8Array`) as they are, so an Avro or Protobuf producer is one more factory.
 */
export type MessageFactory = (messageName: string, payload: unknown) => unknown;
