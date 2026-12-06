/**
 * A message as it travels on a bus: bytes, untouched until a view reads them. A text conversion
 * here would corrupt what is not UTF-8 — a Confluent Avro value starts with a zero byte and a
 * schema id — and no decoder could read it back.
 */
export interface BusMessage {
  /** Where the message travels: a Kafka topic, an AMQP routing key — always the real one, prefix included. */
  readonly topic: string;
  /** The partition key, where the engine has one (Kafka); null elsewhere. */
  readonly key: Uint8Array | null;
  readonly value: Uint8Array;
  /** Transport metadata (e.g. `traceparent`), never part of the value the SUT reads. */
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * The format of the value, for an engine that carries one (AMQP's `content-type`, which a Spring
   * consumer reads to pick its converter). Set when publishing JSON or text; absent for bytes,
   * whose format only their producer knows.
   */
  readonly contentType?: string;
}

/**
 * The technical access to a bus, reduced to what an observation needs.
 *
 * A port, because buses do not look alike: Kafka and RabbitMQ share neither configuration nor API.
 * The driver only depends on these three gestures, and an in-memory fake fills them in ten lines.
 */
export interface MessageBusClient {
  /**
   * Starts receiving the given topics, and hands each message to the collector. Called once, with
   * every topic the views declared: a second subscription is refused by the engine clients. What a
   * topic held before the subscription is not handed over: the first scenario would be credited with it.
   */
  subscribe(topics: readonly string[], onMessage: (message: BusMessage) => void): Promise<void>;

  /** Resolves once the bus has the message, so that the `Then` that follows can observe it. */
  publish(message: BusMessage): Promise<void>;

  /**
   * Whether messages are still on their way: published on a subscribed topic and not yet handed to
   * `onMessage`, or published by the suite on one of `published` and not yet consumed by the services.
   * Optional: an engine that cannot tell is waited for by a grace delay.
   */
  backlog?(published: readonly string[]): Promise<BusBacklog>;

  /** A reader of every topic, from a consumer of its own; none for an engine that cannot follow them all. */
  tap?(options?: TapOptions): BusTap;

  close(): Promise<void>;
}

export interface TapOptions {
  /** How long a drain waits for the tap to catch up with the broker. Defaults to 3 s. */
  readonly drainBoundMs?: number;
}

/** What a drain read; `caughtUp` false when the bound passed first, and a message may sit on the next drain. */
export interface TapDrain {
  readonly messages: readonly ObservedMessage[];
  readonly caughtUp: boolean;
}

/** A message read by a tap: where it lies in its topic; partition 0 and the order of delivery on an engine without partitions. */
export interface ObservedMessage extends BusMessage {
  readonly partition: number;
  readonly offset: number;
}

/**
 * Every topic of a broker, read by a consumer that takes nothing from the suite or the services: what `run --observe`
 * says a step sent.
 */
export interface BusTap {
  /** Reads from now on; opening again does nothing. Rejects, with the reason, a bus it cannot follow. */
  open(): Promise<void>;
  /** What was read since the last drain, once the tap caught up with what the broker holds now, or after a bound. */
  drain(): Promise<TapDrain>;
  close(): Promise<void>;
}

/**
 * `pending`: a message has not reached the suite yet. `assigning`: a watched topic exists on the bus,
 * created during the run, and the subscription has not taken it in yet: what was published on it is
 * still to come, worth waiting for past the scenario's bound. `consuming`: the services have not
 * acknowledged what the suite published, which proves nothing past a bound (a consumer may commit on a
 * timer). `unknown`: the engine cannot tell, and the caller falls back on a grace delay.
 */
export type BusBacklog = 'drained' | 'pending' | 'assigning' | 'consuming' | 'unknown';

/**
 * How much longer than its bound a scenario waits once a topic is being taken in. An engine answers `assigning` for a
 * topic during this long at most in a run: answered at every scenario, it would add it to each.
 */
export const BUS_ASSIGNMENT_BOUND_MS = 3_000;
