import { loadOptional } from '../../drivers/interop';
import { SharedOpening } from '../../drivers/shared-opening';
import type { BusBacklog, BusMessage, BusTap, BusClient, ObservedMessage, TapOptions } from './message-bus-client';

export interface AmqpConfig {
  /** `amqp://user:password@host:5672/vhost`. */
  readonly url: string;
  /** The exchange the service publishes to. Defaults to `amq.topic`, which every broker has. */
  readonly exchange?: string;
}

/** The exchange a broker always has, of type topic: routing-key patterns work on it. */
export const DEFAULT_EXCHANGE = 'amq.topic';

/**
 * The `amqplib` client behind the bus port, opened on an `amqp://` URL.
 *
 * A topic is a **routing key** on the configured exchange. To observe without stealing, the library
 * binds **its own** queue — exclusive, deleted with the connection — to that exchange: the service's
 * queues get every message as before. A service that publishes straight into a queue (the default,
 * nameless exchange) cannot be observed that way: consuming its queue would take the messages away
 * from the service. That exchange is refused with a sentence.
 *
 * `amqplib` is loaded on first use, like the other engine clients: a team that does not observe
 * RabbitMQ does not install it.
 */
export function amqplibClient(config: AmqpConfig): BusClient {
  const exchange = config.exchange ?? DEFAULT_EXCHANGE;
  const connection = new SharedOpening(() => openConnection(config.url));
  const connect = (): Promise<AmqpConnection> => connection.get();
  const publisher = new SharedOpening(() => openPublisher(connect));
  let subscribed = false;
  let observing: { readonly channel: AmqpChannel; readonly queue: string } | null = null;

  const subscribedQueue = async (topics: readonly string[], onMessage: (message: BusMessage) => void): Promise<void> => {
    const channel = await (await connect()).createChannel();
    ignoreErrors(channel);
    await existingExchange(channel, exchange);
    const { queue } = await channel.assertQueue('', { exclusive: true, autoDelete: true, durable: false });
    for (const topic of topics) await channel.bindQueue(queue, exchange, topic);
    await channel.consume(queue, (delivered) => {
      if (delivered !== null) onMessage(busMessageOf(delivered));
    }, { noAck: true });
    observing = { channel, queue };
  };

  return {
    async subscribe(topics, onMessage): Promise<void> {
      if (exchange === '') throw directQueueRefused();
      if (subscribed) throw new Error('This AMQP client is already subscribed.');
      subscribed = true;
      try {
        await subscribedQueue(topics, onMessage);
      } catch (error) {
        subscribed = false;
        throw error;
      }
    },

    async publish(message: BusMessage): Promise<void> {
      const channel = await publisher.get();
      channel.publish(exchange, message.topic, Buffer.from(message.value.buffer, message.value.byteOffset, message.value.byteLength), {
        ...(message.contentType === undefined ? {} : { contentType: message.contentType }),
        headers: { ...message.headers },
      });
      // Wait for the broker to take the message, not for it to be queued locally: the `Then`
      // that follows would observe a journal where it is not yet.
      await channel.waitForConfirms();
    },

    async backlog(published): Promise<BusBacklog> {
      try {
        if (observing !== null && (await readyIn(observing.channel, observing.queue)) > 0) return 'pending';
      } catch {
        return 'unknown';
      }
      // The queues of the services are theirs, unnamed to the library: whether they consumed the
      // suite's message cannot be read without the management API. They are given the time to.
      return published.length > 0 ? 'consuming' : 'drained';
    },

    tap(options?: TapOptions): BusTap {
      return amqpTap(config.url, exchange, options?.drainBoundMs ?? DRAIN_BOUND_MS);
    },

    async close(): Promise<void> {
      const open = connection.take();
      publisher.take();
      subscribed = false;
      observing = null;
      await open?.then((opened) => opened.close());
    },
  };
}

// Every routing key: the pattern `#` matches zero or more words.
const EVERY_ROUTING_KEY = '#';
const DRAIN_BOUND_MS = 3_000;

/**
 * Every routing key of the exchange, read by a queue of its own bound once the tap opens: a queue receives from its
 * binding on, so nothing published before the run comes back, and nothing is taken from the services' queues.
 */
function amqpTap(url: string, exchange: string, drainBoundMs: number): BusTap {
  let opening: Promise<void> | undefined;
  let connection: AmqpConnection | undefined;
  let observing: { readonly channel: AmqpChannel; readonly queue: string } | undefined;
  const read: ObservedMessage[] = [];
  let delivered = 0;

  const forgetFailedOpening = async (error: unknown): Promise<never> => {
    await connection?.close().catch(() => undefined);
    connection = undefined;
    observing = undefined;
    opening = undefined;
    throw error;
  };

  return {
    open() {
      opening ??= (async () => {
        if (exchange === '') throw directQueueRefused();
        connection = await openConnection(url);
        const channel = await connection.createChannel();
        ignoreErrors(channel);
        await existingExchange(channel, exchange);
        const { queue } = await channel.assertQueue('', { exclusive: true, autoDelete: true, durable: false });
        await channel.bindQueue(queue, exchange, EVERY_ROUTING_KEY);
        await channel.consume(queue, (message) => {
          if (message !== null) read.push({ ...busMessageOf(message), partition: 0, offset: delivered++ });
        }, { noAck: true });
        observing = { channel, queue };
      })().catch(forgetFailedOpening);
      return opening;
    },

    async drain() {
      if (observing === undefined) return { messages: [], caughtUp: true };
      const deadline = Date.now() + drainBoundMs;
      let reached = (await readyOrNone(observing.channel, observing.queue)) === 0;
      while (!reached && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        reached = (await readyOrNone(observing.channel, observing.queue)) === 0;
      }
      return { messages: read.splice(0, read.length), caughtUp: reached };
    },

    async close() {
      const open = connection;
      connection = undefined;
      observing = undefined;
      opening = undefined;
      await open?.close().catch(() => undefined);
    },
  };
}

async function readyOrNone(channel: AmqpChannel, queue: string): Promise<number> {
  try {
    return await readyIn(channel, queue);
  } catch {
    return 0;
  }
}

/**
 * The messages of the queue not yet handed to the consumer. Asked on the consuming channel: the
 * broker answers after the deliveries it already sent there, which reach `onMessage` once the
 * answer has been read.
 */
async function readyIn(channel: AmqpChannel, queue: string): Promise<number> {
  const { messageCount } = await channel.checkQueue(queue);
  await new Promise((resolve) => setImmediate(resolve));
  return messageCount;
}

function directQueueRefused(): Error {
  return new Error(
    'The bus is configured on the default exchange (""): its service publishes straight into a queue, ' +
      'and observing that queue would steal the messages from the service. Publish to an exchange ' +
      'and name it: back().withBus({ url, exchange }).',
  );
}

// `checkExchange` rather than `assertExchange`: declaring the service's exchange with the wrong type
// would break the service, and an absent one means the configuration names the wrong exchange.
async function existingExchange(channel: AmqpChannel, exchange: string): Promise<void> {
  try {
    await channel.checkExchange(exchange);
  } catch {
    throw new Error(
      `The exchange "${exchange}" does not exist on the broker. Is the service started, and does it publish ` +
        'to that exchange? Name it in back().withBus({ url, exchange }).',
    );
  }
}

async function openPublisher(connect: () => Promise<AmqpConnection>): Promise<AmqpConfirmChannel> {
  const channel = await (await connect()).createConfirmChannel();
  ignoreErrors(channel);
  return channel;
}

/** An AMQP delivery as the port carries it: the routing key is the topic, the body its value. */
export function busMessageOf(delivered: AmqpDelivery): BusMessage {
  return {
    topic: delivered.fields.routingKey,
    key: null,
    value: delivered.content,
    headers: textHeaders(delivered.properties.headers),
  };
}

function textHeaders(headers: Readonly<Record<string, unknown>> | undefined): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(headers ?? {}).map(([name, value]) => [name, String(value)]));
}

async function openConnection(url: string): Promise<AmqpConnection> {
  const amqp = await loadOptional<AmqplibModule>('amqplib', 'connect', 'npm i -D amqplib');
  const connection = await amqp.connect(url);
  ignoreErrors(connection);
  return connection;
}

// A broker that goes away (the run tearing its stack down) emits 'error'; unheard, it ends the process.
function ignoreErrors(emitter: { on(event: 'error', listener: (error: Error) => void): unknown }): void {
  emitter.on('error', () => undefined);
}

/** What the library uses of `amqplib`, described without depending on it. */
interface AmqplibModule {
  connect(url: string): Promise<AmqpConnection>;
}

interface AmqpConnection {
  createChannel(): Promise<AmqpChannel>;
  createConfirmChannel(): Promise<AmqpConfirmChannel>;
  on(event: 'error', listener: (error: Error) => void): unknown;
  close(): Promise<void>;
}

interface AmqpChannel {
  checkExchange(exchange: string): Promise<unknown>;
  assertQueue(queue: string, options: Record<string, unknown>): Promise<{ queue: string }>;
  bindQueue(queue: string, exchange: string, pattern: string): Promise<unknown>;
  checkQueue(queue: string): Promise<{ messageCount: number }>;
  consume(queue: string, onMessage: (message: AmqpDelivery | null) => void, options: Record<string, unknown>): Promise<unknown>;
  on(event: 'error', listener: (error: Error) => void): unknown;
}

interface AmqpConfirmChannel extends AmqpChannel {
  publish(exchange: string, routingKey: string, content: Buffer, options: Record<string, unknown>): boolean;
  waitForConfirms(): Promise<void>;
}

export interface AmqpDelivery {
  readonly content: Buffer;
  readonly fields: { readonly routingKey: string };
  readonly properties: { readonly headers?: Readonly<Record<string, unknown>> };
}
