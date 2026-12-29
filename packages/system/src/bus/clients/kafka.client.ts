import { loadOptional } from '../../drivers/interop';
import { SharedOpening } from '../../drivers/shared-opening';
import { AwaitedAssignments, EndsAtOpening, endsOfExistingTopic, PartitionEnds, SuitePositions } from './kafka-partitions';
import type { BusBacklog, BusMessage, BusTap, BusClient, ObservedMessage, TapOptions } from './message-bus-client';

export interface ConfluentConfig {
  /** `localhost:9094`, or a comma-separated list. */
  readonly brokers: string;
  /**
   * The test consumer's group. Defaults to a fresh group per run: rejoining a fixed group right
   * after a killed run waits for the broker to expire the dead member.
   */
  readonly groupId?: string;
  readonly clientId?: string;
  /** How long `subscribe` waits for its partitions before failing. Defaults to 60 s. */
  readonly assignmentTimeoutMs?: number;
}

/**
 * The client's own info lines ("Consumer connected"…) land among the suite's output, where the
 * reader takes them for the service's: only warnings and errors are worth their place there.
 */
const WARNINGS_ONLY = 4;

/** Loaded on first use: a team that does not observe Kafka does not install a client. */
export function confluentKafkaClient(config: ConfluentConfig): BusClient {
  const groupId = config.groupId ?? freshGroupId(config.clientId);
  const assignmentTimeoutMs = config.assignmentTimeoutMs ?? ASSIGNMENT_TIMEOUT_MS;
  let consumer: ConfluentConsumer | null = null;
  let subscribing = false;
  const producer = new SharedOpening(() => connectProducer(config));
  const admin = new SharedOpening(() => connectAdmin(config));
  let subscribedTopics: readonly string[] = [];
  const positions = new SuitePositions();
  const awaitedAssignments = new AwaitedAssignments();

  return {
    async subscribe(topics, onMessage): Promise<void> {
      if (consumer !== null || subscribing) throw new Error('This Kafka client is already subscribed.');
      subscribing = true;
      try {
        const opening = await EndsAtOpening.read(await admin.get(), topics);
        positions.startAt(opening);
        consumer = await subscribedConsumer(config, { groupId, assignmentTimeoutMs, topics, opening, positions }, onMessage);
        subscribedTopics = [...topics];
      } finally {
        subscribing = false;
      }
    },

    async publish(message: BusMessage): Promise<void> {
      const open = await producer.get();

      open.produce(
        message.topic,
        null,
        bufferOf(message.value),
        message.key === null ? null : bufferOf(message.key),
        Date.now(),
        undefined,
        toConfluentHeaders(message.headers),
      );
      open.poll();

      // Wait for the broker to take the message, not for it to be queued locally: the `Then` that follows would observe
      // a journal where it is not yet.
      await new Promise<void>((resolve, reject) => {
        open.flush(FLUSH_TIMEOUT_MS, (error) => (error ? reject(error) : resolve()));
      });
    },

    async backlog(published): Promise<BusBacklog> {
      if (consumer === null && published.length === 0) return 'drained';
      try {
        const opened = await admin.get();
        const ends = new PartitionEnds(opened);
        if (consumer !== null && (await awaitsAssignment(consumer, subscribedTopics, ends, awaitedAssignments))) return 'assigning';
        for (const topic of subscribedTopics) if (await positions.behind(topic, ends)) return 'pending';
        if (published.length > 0 && (await servicesBehind(opened, published, groupId, ends))) return 'consuming';
        return 'drained';
      } catch {
        return 'unknown';
      }
    },

    tap(options?: TapOptions): BusTap {
      return kafkaTap(config, assignmentTimeoutMs, options?.drainBoundMs ?? DRAIN_BOUND_MS);
    },

    async close(): Promise<void> {
      const openConsumer = consumer;
      const openProducer = producer.take();
      const openAdmin = admin.take();
      consumer = null;
      subscribedTopics = [];

      await Promise.allSettled([
        openConsumer?.disconnect(),
        openProducer?.then((opened) => new Promise<void>((resolve) => opened.disconnect(() => resolve()))),
        openAdmin?.then((opened) => opened.disconnect()),
      ]);
    },
  };
}

interface Subscription {
  readonly groupId: string;
  readonly assignmentTimeoutMs: number;
  readonly topics: readonly string[];
  readonly opening: EndsAtOpening;
  readonly positions: SuitePositions;
}

/**
 * `auto.offset.reset: earliest` on purpose: a message published before the partitions are assigned is still collected,
 * or the scenario would race its own subscription. What the topics held before is read and passed over: the first
 * scenario would be credited with it.
 */
async function subscribedConsumer(
  config: ConfluentConfig,
  subscription: Subscription,
  onMessage: (message: BusMessage) => void,
): Promise<ConfluentConsumer> {
  const { groupId, assignmentTimeoutMs, topics, opening, positions } = subscription;
  const { KafkaJS } = await load();
  const assignment = partitionAssignment();
  const created = new KafkaJS.Kafka({ 'bootstrap.servers': config.brokers, log_level: WARNINGS_ONLY }).consumer({
    'group.id': groupId,
    'auto.offset.reset': 'earliest',
    // librdkafka rereads the topics every 5 minutes by default: a topic the service creates by publishing to it would
    // be read long after its scenario, if at all.
    'topic.metadata.refresh.interval.ms': 1000,
    // A read with nothing to give waits this long before answering: a partition just assigned is first read after it.
    'fetch.wait.max.ms': 100,
    rebalance_cb: assignment.onRebalance,
  });

  await created.connect();
  await created.subscribe({ topics: [...topics] });
  await created.run({
    eachMessage: async ({ topic, partition, message }) => {
      positions.read(topic, partition, message.offset);
      if (opening.precedes(topic, partition, Number(message.offset))) return;
      onMessage({
        topic,
        key: message.key ?? null,
        ...valueOrDeletion(message.value),
        headers: textHeaders(message.headers),
      });
    },
  });

  // `run` returns before the group rebalance: a message produced in between would be missed
  // by a consumer that has not yet been assigned its partitions.
  try {
    await assignment.within(assignmentTimeoutMs, () => notAssigned(topics, groupId, assignmentTimeoutMs));
  } catch (error) {
    await created.disconnect();
    throw error;
  }

  return created;
}

async function awaitsAssignment(
  consumer: ConfluentConsumer,
  topics: readonly string[],
  ends: PartitionEnds,
  awaited: AwaitedAssignments,
): Promise<boolean> {
  const assigned = new Set(consumer.assignment().map(({ topic }) => topic));
  for (const topic of topics) {
    if ((await endsOfExistingTopic(ends, topic)).length > 0 && awaited.awaits(topic, assigned.has(topic))) return true;
  }
  return false;
}

// Internal topics start with an underscore: the broker's offsets, a schema registry's schemas.
const EVERY_BUSINESS_TOPIC = /^[^_].*/;
const DRAIN_BOUND_MS = 3_000;

/**
 * A consumer of every topic, in a fresh group: it takes nothing from the suite's group or the services', and keeps only
 * what is published once it is open.
 */
function kafkaTap(config: ConfluentConfig, assignmentTimeoutMs: number, drainBoundMs: number): BusTap {
  let opening: Promise<void> | undefined;
  let consumer: ConfluentConsumer | undefined;
  let admin: ConfluentAdmin | undefined;
  const read: ObservedMessage[] = [];
  const next = new Map<string, number>();
  let openedAt: EndsAtOpening | undefined;
  const groupId = `${freshGroupId(config.clientId)}-observe`;

  const forgetFailedOpening = async (error: unknown): Promise<never> => {
    await Promise.allSettled([consumer?.disconnect(), admin?.disconnect()]);
    consumer = undefined;
    admin = undefined;
    opening = undefined;
    throw error;
  };

  return {
    open() {
      opening ??= (async () => {
        admin = await connectAdmin(config);
        openedAt = await EndsAtOpening.read(admin, (await admin.listTopics()).filter((name) => EVERY_BUSINESS_TOPIC.test(name)));
        for (const [at, end] of openedAt.partitions()) next.set(at, end);
        const { KafkaJS } = await load();
        const assignment = partitionAssignment();
        consumer = new KafkaJS.Kafka({ 'bootstrap.servers': config.brokers, log_level: WARNINGS_ONLY }).consumer({
          'group.id': groupId,
          // Not `latest`: a consumer resolves the end a moment after it is assigned, and a message published in
          // between would be lost. It reads from the start, and keeps what lies past the ends read at opening.
          'auto.offset.reset': 'earliest',
          'topic.metadata.refresh.interval.ms': 1000,
          rebalance_cb: assignment.onRebalance,
        });
        await consumer.connect();
        await consumer.subscribe({ topics: [EVERY_BUSINESS_TOPIC] });
        await consumer.run({
          eachMessage: async ({ topic, partition, message }) => {
            const at = `${topic}:${partition}`;
            const offset = Number(message.offset);
            next.set(at, Math.max(next.get(at) ?? 0, offset + 1));
            if (openedAt?.precedes(topic, partition, offset)) return;
            read.push({
              topic,
              partition,
              offset,
              key: message.key ?? null,
              ...valueOrDeletion(message.value),
              headers: textHeaders(message.headers),
            });
          },
        });
        await assignment.within(assignmentTimeoutMs, () => notAssigned(['every topic'], groupId, assignmentTimeoutMs));
      })().catch(forgetFailedOpening);
      return opening;
    },

    async drain() {
      if (admin === undefined) return { messages: [], caughtUp: true };
      const deadline = Date.now() + drainBoundMs;
      let reached = await caughtUpWith(admin, next);
      while (!reached && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        reached = await caughtUpWith(admin, next);
      }
      return { messages: read.splice(0, read.length), caughtUp: reached };
    },

    async close() {
      await consumer?.disconnect();
      await admin?.disconnect().catch(() => undefined);
      consumer = undefined;
      admin = undefined;
      opening = undefined;
    },
  };
}

/** Whether the tap has read every business topic up to the end the broker gives now. */
async function caughtUpWith(opened: ConfluentAdmin, next: ReadonlyMap<string, number>): Promise<boolean> {
  for (const topic of (await opened.listTopics()).filter((name) => EVERY_BUSINESS_TOPIC.test(name))) {
    for (const { partition, high } of await opened.fetchTopicOffsets(topic)) {
      // A topic created during the run has no end read at opening: it is read from its start.
      if (Number(high) > (next.get(`${topic}:${partition}`) ?? 0)) return false;
    }
  }
  return true;
}

// librdkafka's ConsumerGroupStates.STABLE: a group being rebalanced or left empty by a stopped
// service would never catch up, and would hold every scenario at its bound.
const STABLE_GROUP = 3;

/**
 * Whether a consumer group of the services, assigned a partition of a topic the suite published to,
 * has not committed up to its end yet. A commit follows the handling of the message: once it is
 * there, the service has written what the event made it write.
 */
async function servicesBehind(admin: ConfluentAdmin, published: readonly string[], ownGroup: string, ends: PartitionEnds): Promise<boolean> {
  const { groups } = await admin.listGroups();
  const others = groups.filter((group) => group.state === STABLE_GROUP && group.groupId !== ownGroup).map((group) => group.groupId);
  if (others.length === 0) return false;

  const { groups: described } = await admin.describeGroups(others);
  for (const group of described) {
    const assigned = group.members
      .flatMap((member) => member.assignment?.topicPartitions ?? [])
      .filter((owned) => published.includes(owned.topic));
    if (assigned.length === 0) continue;

    const topics = [...new Set(assigned.map((owned) => owned.topic))];
    const committed = await admin.fetchOffsets({ groupId: group.groupId, topics });
    // Read by the partitions assigned: the broker gives no line for a topic the group never committed on.
    for (const topic of topics) {
      const partitions = committed.find((entry) => entry.topic === topic)?.partitions ?? [];
      for (const end of await ends.of(topic)) {
        if (!assigned.some((owned) => owned.topic === topic && owned.partition === end.partition)) continue;
        const offset = Number(partitions.find((entry) => entry.partition === end.partition)?.offset ?? -1);
        if (end.high > (offset >= 0 ? offset : end.low)) return true;
      }
    }
  }
  return false;
}

async function connectAdmin(config: ConfluentConfig): Promise<ConfluentAdmin> {
  const { KafkaJS } = await load();
  const admin = new KafkaJS.Kafka({ 'bootstrap.servers': config.brokers, log_level: WARNINGS_ONLY }).admin();
  await admin.connect();
  return admin;
}

const FLUSH_TIMEOUT_MS = 10_000;

// Above the broker's default session timeout (45 s), so a member left by a killed run usually
// expires before the wait gives up. One killed mid-rebalance can hold the group for
// max.poll.interval (5 min): the error then names the group instead.
const ASSIGNMENT_TIMEOUT_MS = 60_000;

const ERR_ASSIGN_PARTITIONS = -175;

function freshGroupId(clientId: string | undefined): string {
  return `${clientId ?? 'semantic-cucumber'}-${process.pid}-${Date.now()}`;
}

interface PartitionAssignment {
  readonly onRebalance: (event: { readonly code: number }) => void;
  within(timeoutMs: number, onTimeout: () => Error): Promise<void>;
}

function partitionAssignment(): PartitionAssignment {
  let markAssigned: () => void = () => undefined;
  const assigned = new Promise<void>((resolve) => {
    markAssigned = resolve;
  });

  return {
    onRebalance(event) {
      if (event.code === ERR_ASSIGN_PARTITIONS) markAssigned();
    },
    async within(timeoutMs, onTimeout) {
      let timer: NodeJS.Timeout | undefined;
      const expired = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(onTimeout()), timeoutMs);
      });
      try {
        await Promise.race([assigned, expired]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

function notAssigned(topics: readonly string[], groupId: string, timeoutMs: number): Error {
  return new Error(
    `Kafka topics ${topics.join(', ')} not assigned after ${timeoutMs / 1000} s: ` +
      `is consumer group "${groupId}" still held by another consumer? ` +
      'Omit `groupId` to get a fresh group per run.',
  );
}

async function connectProducer(config: ConfluentConfig): Promise<ConfluentProducer> {
  const { Producer } = await load();
  const producer = new Producer({
    'metadata.broker.list': config.brokers,
    'client.id': config.clientId ?? 'semantic-cucumber',
  });

  await new Promise<void>((resolve, reject) => {
    producer.connect(undefined, (error) => (error ? reject(error) : resolve()));
  });

  return producer;
}

/** What the library uses of the Confluent client, described without depending on it. */
interface ConfluentModule {
  KafkaJS: {
    Kafka: new (config: Record<string, unknown>) => {
      consumer(config: Record<string, unknown>): ConfluentConsumer;
      admin(): ConfluentAdmin;
    };
  };
  Producer: new (config: Record<string, unknown>) => ConfluentProducer;
}

interface ConfluentConsumer {
  connect(): Promise<void>;
  subscribe(subscription: { topics: (string | RegExp)[] }): Promise<void>;
  run(handler: {
    eachMessage: (payload: {
      topic: string;
      partition: number;
      message: { key?: Buffer | null; value?: Buffer | null; headers?: ConfluentReceivedHeaders; offset: string };
    }) => Promise<void>;
  }): Promise<void>;
  disconnect(): Promise<void>;
  assignment(): Array<{ topic: string; partitions: number[] }>;
}

interface ConfluentAdmin {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  fetchTopicOffsets(topic: string): Promise<Array<{ partition: number; low: string; high: string }>>;
  listTopics(): Promise<string[]>;
  listGroups(): Promise<{ groups: Array<{ groupId: string; state: number }> }>;
  describeGroups(groupIds: string[]): Promise<{
    groups: Array<{ groupId: string; members: Array<{ assignment?: { topicPartitions?: Array<{ topic: string; partition: number }> } }> }>;
  }>;
  fetchOffsets(options: { groupId: string; topics: string[] }): Promise<Array<{ topic: string; partitions: Array<{ partition: number; offset: string }> }>>;
}

/** librdkafka's header shape: an array of single-key objects, order and duplicates preserved. */
export type ConfluentHeaders = Array<Record<string, Buffer>>;

type ConfluentHeaderValue = Buffer | string | undefined;
type ConfluentReceivedHeaders = Record<string, ConfluentHeaderValue | ConfluentHeaderValue[]>;

function valueOrDeletion(value: Buffer | null | undefined): { value: Uint8Array; deleted?: true } {
  return value === null || value === undefined ? { value: new Uint8Array(), deleted: true } : { value };
}

/** Headers as text, as the port carries them; a header repeated on the message keeps its last value. */
export function textHeaders(headers: ConfluentReceivedHeaders | undefined): Readonly<Record<string, string>> | undefined {
  if (headers === undefined) return undefined;
  const read: Record<string, string> = {};
  for (const [name, received] of Object.entries(headers)) {
    const value = Array.isArray(received) ? received.at(-1) : received;
    if (value !== undefined) read[name] = value.toString();
  }
  return read;
}

/** The same bytes, seen as a Buffer without copying them. */
function bufferOf(bytes: Uint8Array): Buffer {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export function toConfluentHeaders(
  headers: Readonly<Record<string, string>> | undefined,
): ConfluentHeaders | undefined {
  const entries = Object.entries(headers ?? {});
  if (entries.length === 0) return undefined;
  return entries.map(([key, value]) => ({ [key]: Buffer.from(value) }));
}

interface ConfluentProducer {
  connect(metadataOptions: undefined, callback: (error?: Error) => void): void;
  produce(
    topic: string,
    partition: number | null,
    value: Buffer,
    key: Buffer | null,
    timestamp: number,
    opaque?: unknown,
    headers?: ConfluentHeaders,
  ): void;
  poll(): void;
  flush(timeoutMs: number, callback: (error?: Error) => void): void;
  disconnect(callback: () => void): void;
}

function load(): Promise<ConfluentModule> {
  return loadOptional<ConfluentModule>(
    '@confluentinc/kafka-javascript',
    // `Producer` rather than `KafkaJS`: Node's lexer does not detect it, so only its absence proves the module was not
    // merged (see `interop`).
    'Producer',
    'npm i -D @confluentinc/kafka-javascript',
  );
}
