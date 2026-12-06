/**
 * Where a bus is, and what its engine needs. Options of the other engine are ignored: the same
 * infra line serves a Kafka stack and a RabbitMQ one, the URL alone switching between them.
 */
export interface BusConfig {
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
   * The formats of the producers whose events the suite publishes, by name: `(eventName, payload) => message`.
   * An object leaves as JSON, a string as UTF-8, bytes as they are. Read on the default bus, the one events go out on.
   */
  readonly messageFactories?: Readonly<Record<string, MessageFactory>>;
}

/** Shapes the message of an event from its type and its payload: the format of its producer. */
export type MessageFactory = (eventName: string, payload: unknown) => unknown;
