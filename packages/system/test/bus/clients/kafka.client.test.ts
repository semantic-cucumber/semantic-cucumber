import { afterEach, describe, expect, it, vi } from 'vitest';
import { confluentKafkaClient, toConfluentHeaders } from '../../../src/bus/clients/kafka.client';
import { BUS_ASSIGNMENT_BOUND_MS } from '../../../src/bus/clients/message-bus-client';

type EachMessage = (payload: {
  topic: string;
  partition: number;
  message: { value: Buffer | null; key?: Buffer | null; headers?: Record<string, Buffer | string | Array<Buffer | string> | undefined>; offset: string };
}) => Promise<void>;

const broker = vi.hoisted(() => ({
  consumerConfigs: [] as Array<Record<string, unknown>>,
  disconnected: 0,
  assignOnRun: true,
  eachMessage: null as EachMessage | null,
  ends: {} as Record<string, Array<{ partition: number; low: string; high: string }>>,
  unknownTopics: [] as string[],
  offsetsFail: false,
  subscribedTopics: [] as string[],
  unassigned: [] as string[],
  groups: [] as Array<{ groupId: string; state: number; assigned: Array<{ topic: string; partition: number }> }>,
  committed: {} as Record<string, Array<{ topic: string; partitions: Array<{ partition: number; offset: string }> }>>,
  adminFails: false,
  produced: [] as Array<{ topic: string; value: Buffer; key: Buffer | null }>,
  producerConnects: 0,
  producerConnectFails: false,
  producerDisconnected: 0,
  consumerDisconnectFails: false,
  adminDisconnected: 0,
}));

vi.mock('../../../src/drivers/interop', () => ({
  loadOptional: async () => ({
    KafkaJS: {
      Kafka: class {
        consumer(config: Record<string, unknown>) {
          broker.consumerConfigs.push(config);
          const onRebalance = config['rebalance_cb'] as (event: { code: number }) => void;
          return {
            connect: async () => undefined,
            subscribe: async ({ topics }: { topics: string[] }) => {
              broker.subscribedTopics = topics;
            },
            assignment: () =>
              broker.subscribedTopics
                .filter((topic) => !broker.unassigned.includes(topic))
                .map((topic) => ({ topic, partitions: (broker.ends[topic] ?? [{ partition: 0 }]).map(({ partition }) => partition) })),
            run: async (handler: { eachMessage: EachMessage }) => {
              broker.eachMessage = handler.eachMessage;
              if (broker.assignOnRun) setTimeout(() => onRebalance({ code: -175 }), 5);
            },
            disconnect: async () => {
              broker.disconnected += 1;
              if (broker.consumerDisconnectFails) throw new Error('consumer already gone');
            },
          };
        }

        admin() {
          return {
            connect: async () => {
              if (broker.adminFails) throw new Error('broker unreachable');
            },
            disconnect: async () => {
              broker.adminDisconnected += 1;
            },
            fetchTopicOffsets: async (topic: string) => {
              if (broker.offsetsFail) throw Object.assign(new Error('Request timed out'), { code: -185 });
              if (broker.unknownTopics.includes(topic)) throw Object.assign(new Error('Unknown topic or partition'), { code: 3 });
              return broker.ends[topic] ?? [];
            },
            listTopics: async () => Object.keys(broker.ends),
            listGroups: async () => ({ groups: broker.groups.map(({ groupId, state }) => ({ groupId, state })) }),
            describeGroups: async (ids: string[]) => ({
              groups: broker.groups
                .filter((group) => ids.includes(group.groupId))
                .map((group) => ({ groupId: group.groupId, members: [{ assignment: { topicPartitions: group.assigned } }] })),
            }),
            fetchOffsets: async ({ groupId }: { groupId: string }) => broker.committed[groupId] ?? [],
          };
        }
      },
    },
    Producer: class {
      connect(_options: undefined, callback: (error?: Error) => void) {
        broker.producerConnects += 1;
        setTimeout(() => callback(broker.producerConnectFails ? new Error('broker unreachable') : undefined), 1);
      }
      disconnect(callback: () => void) {
        broker.producerDisconnected += 1;
        callback();
      }
      produce(topic: string, _partition: null, value: Buffer, key: Buffer | null) {
        broker.produced.push({ topic, value, key });
      }
      poll() {}
      flush(_timeout: number, callback: (error?: Error) => void) {
        callback();
      }
    },
  }),
}));

afterEach(() => {
  broker.consumerConfigs.length = 0;
  broker.disconnected = 0;
  broker.assignOnRun = true;
  broker.eachMessage = null;
  broker.ends = {};
  broker.unknownTopics = [];
  broker.offsetsFail = false;
  broker.subscribedTopics = [];
  broker.unassigned = [];
  vi.useRealTimers();
  broker.groups = [];
  broker.committed = {};
  broker.adminFails = false;
  broker.produced = [];
  broker.producerConnects = 0;
  broker.producerConnectFails = false;
  broker.producerDisconnected = 0;
  broker.consumerDisconnectFails = false;
  broker.adminDisconnected = 0;
});

describe('the connections of a Kafka client', () => {
  const message = { topic: 't', key: null, value: new Uint8Array([1]), headers: {} };

  it('opens one producer for two messages published at the same time', async () => {
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'g' });

    await Promise.all([client.publish(message), client.publish(message)]);

    expect(broker.producerConnects).toBe(1);
    expect(broker.produced).toHaveLength(2);
  });

  it('opens the producer again once a connection failed, instead of replaying the failure', async () => {
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'g' });
    broker.producerConnectFails = true;
    await expect(client.publish(message)).rejects.toThrow('broker unreachable');

    broker.producerConnectFails = false;
    await client.publish(message);

    expect(broker.produced).toHaveLength(1);
  });

  it('refuses a second subscription made while the first is still under way', async () => {
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'g' });

    const results = await Promise.allSettled([client.subscribe(['t'], () => undefined), client.subscribe(['t'], () => undefined)]);

    expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
    expect(broker.consumerConfigs).toHaveLength(1);
  });

  it('closes the producer and the admin though the consumer fails to disconnect', async () => {
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'g' });
    await client.subscribe(['t'], () => undefined);
    await client.publish(message);
    await client.backlog([]);
    broker.consumerDisconnectFails = true;

    await client.close();

    expect([broker.disconnected, broker.producerDisconnected, broker.adminDisconnected]).toEqual([1, 1, 1]);
  });

  it('opens its tap again once an opening failed, closing the admin that opening had connected', async () => {
    const tap = confluentKafkaClient({ brokers: 'b', assignmentTimeoutMs: 20 }).tap!({ drainBoundMs: 60 });
    broker.assignOnRun = false;
    await expect(tap.open()).rejects.toThrow();
    expect(broker.adminDisconnected).toBe(1);

    broker.assignOnRun = true;
    await tap.open();

    expect(broker.consumerConfigs).toHaveLength(2);
  });
});

describe('headers in the librdkafka format', () => {
  it('converts each header into a single-key object with a Buffer value', () => {
    const headers = toConfluentHeaders({ traceparent: 'tp', other: 'o' });

    expect(headers).toEqual([{ traceparent: Buffer.from('tp') }, { other: Buffer.from('o') }]);
  });

  it('produces no header when there is none', () => {
    expect(toConfluentHeaders(undefined)).toBeUndefined();
    expect(toConfluentHeaders({})).toBeUndefined();
  });
});

describe('Kafka subscription', () => {
  it('returns only once the partitions are assigned', async () => {
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'g' });
    let subscribed = false;

    const subscription = client.subscribe(['orders'], () => undefined).then(() => {
      subscribed = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 1));

    expect(subscribed).toBe(false);
    await subscription;
    expect(subscribed).toBe(true);
  });

  it('fails, naming the topic and the group, when the partitions do not come', async () => {
    broker.assignOnRun = false;
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'held-group', assignmentTimeoutMs: 20 });

    await expect(client.subscribe(['orders'], () => undefined)).rejects.toThrow(
      /topics orders not assigned after 0.02 s: is consumer group "held-group" still held/,
    );
    expect(broker.disconnected).toBe(1);
  });

  it('can subscribe again after a failed subscription', async () => {
    broker.assignOnRun = false;
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'g', assignmentTimeoutMs: 20 });
    await expect(client.subscribe(['orders'], () => undefined)).rejects.toThrow();

    broker.assignOnRun = true;

    await expect(client.subscribe(['orders'], () => undefined)).resolves.toBeUndefined();
  });

  it('joins the given group as it is', async () => {
    await confluentKafkaClient({ brokers: 'b', groupId: 'shop-tests' }).subscribe(['t'], () => undefined);

    expect(broker.consumerConfigs[0]?.['group.id']).toBe('shop-tests');
  });

  it('hands over a deletion, a key sent with no value, and says it is one', async () => {
    const received: unknown[] = [];
    await confluentKafkaClient({ brokers: 'b' }).subscribe(['orders'], (message) => received.push({ key: message.key?.toString(), length: message.value.length, deleted: message.deleted }));

    await broker.eachMessage!({ topic: 'orders', partition: 0, message: { value: null, key: Buffer.from('o-1'), offset: '0' } });
    await broker.eachMessage!({ topic: 'orders', partition: 0, message: { value: Buffer.from(''), key: null, offset: '1' } });

    expect(received).toEqual([
      { key: 'o-1', length: 0, deleted: true },
      { key: undefined, length: 0, deleted: undefined },
    ]);
  });

  it('hands over nothing a partition held before the subscription, and everything published after it', async () => {
    broker.ends = { orders: [{ partition: 0, low: '0', high: '2' }, { partition: 1, low: '0', high: '1' }] };
    const received: string[] = [];
    await confluentKafkaClient({ brokers: 'b' }).subscribe(['orders'], (message) => received.push(message.value.toString()));

    for (const [partition, offset] of [[0, 0], [0, 1], [1, 0], [0, 2], [1, 1]] as const) {
      await broker.eachMessage!({ topic: 'orders', partition, message: { value: Buffer.from(`${partition}:${offset}`), offset: String(offset) } });
    }

    expect(received).toEqual(['0:2', '1:1']);
  });

  it('reads from its start a topic that did not exist yet when it subscribed', async () => {
    broker.unknownTopics = ['refunds'];
    const received: string[] = [];
    await confluentKafkaClient({ brokers: 'b' }).subscribe(['refunds'], (message) => received.push(message.value.toString()));

    await broker.eachMessage!({ topic: 'refunds', partition: 0, message: { value: Buffer.from('r-1'), offset: '0' } });

    expect(received).toEqual(['r-1']);
  });

  it('fails when it cannot read where the topics end, rather than reading them whole', async () => {
    broker.adminFails = true;
    await expect(confluentKafkaClient({ brokers: 'b' }).subscribe(['orders'], () => undefined)).rejects.toThrow('broker unreachable');

    broker.adminFails = false;
    broker.offsetsFail = true;
    await expect(confluentKafkaClient({ brokers: 'b' }).subscribe(['orders'], () => undefined)).rejects.toThrow('Request timed out');
  });

  it('rereads the topics of the broker every second, and reads a partition just assigned at once, to find a topic created during the run', async () => {
    await confluentKafkaClient({ brokers: 'b' }).subscribe(['orders'], () => undefined);

    expect(broker.consumerConfigs[0]).toEqual(expect.objectContaining({ 'topic.metadata.refresh.interval.ms': 1000, 'fetch.wait.max.ms': 100 }));
  });

  it('takes a fresh group, prefixed with the clientId, when none is given', async () => {
    await confluentKafkaClient({ brokers: 'b', clientId: 'inventory-ti' }).subscribe(['t'], () => undefined);
    await new Promise((resolve) => setTimeout(resolve, 2));
    await confluentKafkaClient({ brokers: 'b', clientId: 'inventory-ti' }).subscribe(['t'], () => undefined);

    const [first, second] = broker.consumerConfigs.map((config) => config['group.id']);
    expect(first).toMatch(/^inventory-ti-/);
    expect(second).toMatch(/^inventory-ti-/);
    expect(first).not.toBe(second);
  });
});

describe('what is still on its way on Kafka', () => {
  const STABLE = 3;
  const EMPTY = 5;
  const deliver = (topic: string, partition: number, offset: number) =>
    broker.eachMessage!({ topic, partition, message: { value: Buffer.from('{}'), offset: String(offset) } });

  it('is pending while the suite has not read a partition up to its end', async () => {
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'suite' });
    await client.subscribe(['customers'], () => undefined);
    broker.ends = { customers: [{ partition: 0, low: '0', high: '2' }] };
    await deliver('customers', 0, 0);

    await expect(client.backlog([])).resolves.toBe('pending');

    await deliver('customers', 0, 1);
    await expect(client.backlog([])).resolves.toBe('drained');
  });

  it('is drained right after subscribing to a partition that held older messages', async () => {
    broker.ends = { customers: [{ partition: 0, low: '0', high: '4' }] };
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'suite' });
    await client.subscribe(['customers'], () => undefined);

    await expect(client.backlog([])).resolves.toBe('drained');
  });

  // A group that resumes at its committed offset, or the earliest read, goes over what preceded the subscription.
  it('stays drained while it goes over what the partition held before the subscription', async () => {
    broker.ends = { customers: [{ partition: 0, low: '0', high: '4' }] };
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'suite' });
    await client.subscribe(['customers'], () => undefined);

    await deliver('customers', 0, 0);

    await expect(client.backlog([])).resolves.toBe('drained');
  });

  it('counts a partition it had no end for when it subscribed from its low mark, where the suite starts', async () => {
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'suite' });
    await client.subscribe(['customers'], () => undefined);
    broker.ends = { customers: [{ partition: 0, low: '4', high: '4' }, { partition: 1, low: '0', high: '1' }] };

    await expect(client.backlog([])).resolves.toBe('pending');
  });

  it('is consuming while a service group assigned the published topic has not committed up to its end', async () => {
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'suite' });
    broker.ends = { orders: [{ partition: 0, low: '0', high: '3' }] };
    broker.groups = [{ groupId: 'shipping', state: STABLE, assigned: [{ topic: 'orders', partition: 0 }] }];
    broker.committed = { shipping: [{ topic: 'orders', partitions: [{ partition: 0, offset: '2' }] }] };

    await expect(client.backlog(['orders'])).resolves.toBe('consuming');

    broker.committed = { shipping: [{ topic: 'orders', partitions: [{ partition: 0, offset: '3' }] }] };
    await expect(client.backlog(['orders'])).resolves.toBe('drained');
  });

  it('reads a group that never committed from the low mark', async () => {
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'suite' });
    broker.ends = { orders: [{ partition: 0, low: '0', high: '1' }] };
    broker.groups = [{ groupId: 'shipping', state: STABLE, assigned: [{ topic: 'orders', partition: 0 }] }];
    broker.committed = { shipping: [{ topic: 'orders', partitions: [{ partition: 0, offset: '-1' }] }] };

    await expect(client.backlog(['orders'])).resolves.toBe('consuming');
  });

  // The broker answers nothing for a topic its group never committed on: the first event of a run, on each topic.
  it('reads a group the broker gives no offset for, on the topic or its partition, from the low mark', async () => {
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'suite' });
    broker.ends = { orders: [{ partition: 0, low: '0', high: '1' }] };
    broker.groups = [{ groupId: 'shipping', state: STABLE, assigned: [{ topic: 'orders', partition: 0 }] }];

    broker.committed = {};
    await expect(client.backlog(['orders'])).resolves.toBe('consuming');

    broker.committed = { shipping: [{ topic: 'orders', partitions: [] }] };
    await expect(client.backlog(['orders'])).resolves.toBe('consuming');
  });

  it('waits for no group left empty, no group of another topic, nor its own', async () => {
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'suite' });
    broker.ends = { orders: [{ partition: 0, low: '0', high: '3' }], customers: [{ partition: 0, low: '0', high: '9' }] };
    broker.groups = [
      { groupId: 'stopped-service', state: EMPTY, assigned: [{ topic: 'orders', partition: 0 }] },
      { groupId: 'notifications', state: STABLE, assigned: [{ topic: 'customers', partition: 0 }] },
      { groupId: 'suite', state: STABLE, assigned: [{ topic: 'orders', partition: 0 }] },
    ];

    await expect(client.backlog(['orders'])).resolves.toBe('drained');
  });

  it('is drained though a watched topic does not exist yet', async () => {
    broker.unknownTopics = ['refunds'];
    broker.ends = { orders: [{ partition: 0, low: '0', high: '1' }] };
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'suite' });
    await client.subscribe(['refunds', 'orders'], () => undefined);

    await expect(client.backlog([])).resolves.toBe('drained');
  });

  it('is pending on a topic behind though another watched topic does not exist yet', async () => {
    broker.unknownTopics = ['refunds'];
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'suite' });
    await client.subscribe(['refunds', 'orders'], () => undefined);
    broker.ends = { orders: [{ partition: 0, low: '0', high: '1' }] };

    await expect(client.backlog([])).resolves.toBe('pending');
  });

  it('is assigning while a watched topic exists without its partitions assigned yet, then reads it', async () => {
    broker.unknownTopics = ['refunds'];
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'suite' });
    await client.subscribe(['orders', 'refunds'], () => undefined);
    broker.unknownTopics = [];
    broker.ends = { refunds: [{ partition: 0, low: '0', high: '1' }] };
    broker.unassigned = ['refunds'];

    await expect(client.backlog([])).resolves.toBe('assigning');

    broker.unassigned = [];
    await expect(client.backlog([])).resolves.toBe('pending');
    await deliver('refunds', 0, 0);
    await expect(client.backlog([])).resolves.toBe('drained');
  });

  // A partition another member of a shared group holds is never assigned: waiting for it at every scenario would cost the run.
  it('waits for the assignment of a topic once in the run, then counts it as behind', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'suite' });
    await client.subscribe(['refunds'], () => undefined);
    broker.ends = { refunds: [{ partition: 0, low: '0', high: '1' }] };
    broker.unassigned = ['refunds'];
    await expect(client.backlog([])).resolves.toBe('assigning');

    vi.setSystemTime(Date.now() + BUS_ASSIGNMENT_BOUND_MS + 1);

    await expect(client.backlog([])).resolves.toBe('pending');
  });

  it('cannot tell when the broker does not answer', async () => {
    broker.adminFails = true;
    const client = confluentKafkaClient({ brokers: 'b', groupId: 'suite' });

    await expect(client.backlog(['orders'])).resolves.toBe('unknown');
  });
});

// A Confluent Avro message starts with a zero byte and a schema id: as text, it no longer reads back.
const CONFLUENT_LIKE = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x2a, 0xff, 0xfe, 0xc3, 0x28]);

describe('the bytes of a Kafka message', () => {
  const subscribedClient = async (onMessage: (message: unknown) => void) => {
    const client = confluentKafkaClient({ brokers: 'localhost:9092', groupId: 'g' });
    await client.subscribe(['audit'], onMessage);
    return client;
  };

  it('hands over the value and the key exactly as they were received', async () => {
    const received: Array<{ value: Uint8Array; key: Uint8Array | null }> = [];
    await subscribedClient((message) => received.push(message as { value: Uint8Array; key: Uint8Array | null }));

    await broker.eachMessage!({ topic: 'audit', partition: 0, message: { value: CONFLUENT_LIKE, key: Buffer.from([0x00, 0x01, 0xff]), offset: '0' } });

    expect([...(received[0]?.value ?? [])]).toEqual([0x00, 0x00, 0x00, 0x00, 0x2a, 0xff, 0xfe, 0xc3, 0x28]);
    expect([...(received[0]?.key ?? [])]).toEqual([0x00, 0x01, 0xff]);
  });

  it('hands over the headers of a received message, as text', async () => {
    const received: Array<{ headers?: Record<string, string> }> = [];
    await subscribedClient((message) => received.push(message as { headers?: Record<string, string> }));

    await broker.eachMessage!({
      topic: 'audit',
      partition: 0,
      message: { value: Buffer.from('{}'), headers: { traceparent: Buffer.from('00-abc-def-01'), source: 'orders' }, offset: '0' },
    });

    expect(received[0]?.headers).toEqual({ traceparent: '00-abc-def-01', source: 'orders' });
  });

  it('publishes the value and the key exactly as given', async () => {
    const client = confluentKafkaClient({ brokers: 'localhost:9092' });

    await client.publish({ topic: 'audit', key: new Uint8Array([0x00, 0xff]), value: new Uint8Array(CONFLUENT_LIKE) });

    expect([...(broker.produced[0]?.value ?? [])]).toEqual([0x00, 0x00, 0x00, 0x00, 0x2a, 0xff, 0xfe, 0xc3, 0x28]);
    expect([...(broker.produced[0]?.key ?? [])]).toEqual([0x00, 0xff]);
  });
});

describe('the tap of run --observe on Kafka', () => {
  const deliver = (topic: string, offset: number, value = '{}') =>
    broker.eachMessage!({ topic, partition: 0, message: { value: Buffer.from(value), key: null, offset: String(offset) } });

  async function openTap(drainBoundMs = 60) {
    const tap = confluentKafkaClient({ brokers: 'b' }).tap!({ drainBoundMs });
    await tap.open();
    return tap;
  }

  it('keeps only what a topic received once it opened', async () => {
    broker.ends = { 'shop.orders': [{ partition: 0, low: '0', high: '2' }] };
    const tap = await openTap();
    await deliver('shop.orders', 1, '{"old":true}');
    await deliver('shop.orders', 2, '{"id":"o-1"}');
    broker.ends = { 'shop.orders': [{ partition: 0, low: '0', high: '3' }] };

    const drained = await tap.drain();

    expect(drained.caughtUp).toBe(true);
    expect(drained.messages.map((message) => message.offset)).toEqual([2]);
  });

  it('waits for a topic created during the run, read from its start', async () => {
    broker.ends = { 'shop.orders': [{ partition: 0, low: '0', high: '0' }] };
    const tap = await openTap(2_000);
    broker.ends = { ...broker.ends, 'shop.refunds': [{ partition: 0, low: '0', high: '1' }] };
    setTimeout(() => void deliver('shop.refunds', 0, '{"id":"r-1"}'), 100);

    const drained = await tap.drain();

    expect(drained).toEqual(expect.objectContaining({ caughtUp: true }));
    expect(drained.messages.map((message) => message.topic)).toEqual(['shop.refunds']);
  });

  it('keeps a deletion, and says it is one', async () => {
    broker.ends = { 'shop.orders': [{ partition: 0, low: '0', high: '0' }] };
    const tap = await openTap();
    await broker.eachMessage!({ topic: 'shop.orders', partition: 0, message: { value: null, key: Buffer.from('o-1'), offset: '0' } });
    broker.ends = { 'shop.orders': [{ partition: 0, low: '0', high: '1' }] };

    expect((await tap.drain()).messages.map((message) => message.deleted)).toEqual([true]);
  });

  it('says when it had not caught up with the broker at the bound', async () => {
    broker.ends = { 'shop.orders': [{ partition: 0, low: '0', high: '0' }] };
    const tap = await openTap();
    broker.ends = { 'shop.orders': [{ partition: 0, low: '0', high: '1' }] };

    expect((await tap.drain()).caughtUp).toBe(false);
  });
});
