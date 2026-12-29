import type { Adapters } from '../../adapters';
export interface BusMessageShape {
  /** Where the message travels: a Kafka topic, an AMQP routing key — always the real one, prefix included. */
  readonly topic: string;
  /** The partition key, where the engine has one (Kafka); null elsewhere. */
  readonly key: Uint8Array | null;
  readonly value: Uint8Array;
  /** A deletion: the key was sent with no value, as Kafka says it. `value` is then empty. */
  readonly deleted?: true;
  /** Transport metadata (e.g. `traceparent`), never part of the value the SUT reads. */
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * The format of the value, for an engine that carries one (AMQP's `content-type`, which a Spring
   * consumer reads to pick its converter). Set when publishing JSON or text; absent for bytes,
   * whose format only their producer knows.
   */
  readonly contentType?: string;
}

export type BusMessage = Adapters.BusMessage;

export interface BusClientShape {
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
   * An engine that cannot tell answers `unknown`, and is waited for by a grace delay at the end of every scenario.
   */
  backlog(published: readonly string[]): Promise<BusBacklog>;

  /** A reader of every topic, from a consumer of its own; none for an engine that cannot follow them all. */
  tap?(options?: TapOptions): BusTap;

  close(): Promise<void>;
}

export type BusClient = Adapters.BusClient;

export interface TapOptionsShape {
  /** How long a drain waits for the tap to catch up with the broker. Defaults to 3 s. */
  readonly drainBoundMs?: number;
}

export type TapOptions = Adapters.TapOptions;

export interface TapDrainShape {
  readonly messages: readonly ObservedMessage[];
  readonly caughtUp: boolean;
}

export type TapDrain = Adapters.TapDrain;

export interface ObservedMessageShape extends BusMessage {
  readonly partition: number;
  readonly offset: number;
}

export type ObservedMessage = Adapters.ObservedMessage;

export interface BusTapShape {
  /** Reads from now on; opening again does nothing. Rejects, with the reason, a bus it cannot follow. */
  open(): Promise<void>;
  /** What was read since the last drain, once the tap caught up with what the broker holds now, or after a bound. */
  drain(): Promise<TapDrain>;
  close(): Promise<void>;
}

export type BusTap = Adapters.BusTap;

export type BusBacklog = Adapters.BusBacklog;

/**
 * How much longer than its bound a scenario waits once a topic is being taken in. An engine answers `assigning` for a
 * topic during this long at most in a run: answered at every scenario, it would add it to each.
 */
export const BUS_ASSIGNMENT_BOUND_MS = 3_000;
