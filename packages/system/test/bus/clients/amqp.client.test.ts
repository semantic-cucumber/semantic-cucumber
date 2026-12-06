import { afterEach, describe, expect, it, vi } from 'vitest';
import { amqplibClient, busMessageOf } from '../../../src/bus/clients/amqp.client';
import type { BusMessage } from '../../../src/bus/clients/message-bus-client';

/** An in-memory RabbitMQ: exchanges, the queues bound to them, and what each queue received. */
const broker = vi.hoisted(() => {
  type Delivery = { content: Buffer; fields: { routingKey: string }; properties: { headers?: Record<string, unknown> } };
  const state = {
    exchanges: new Set<string>(['amq.topic', 'shop']),
    bindings: [] as Array<{ queue: string; exchange: string; pattern: string }>,
    queues: new Map<string, { exclusive: boolean; consumers: Array<(message: Delivery | null) => void> }>(),
    confirmsAwaited: 0,
    closed: 0,
    published: [] as Array<{ exchange: string; routingKey: string }>,
    contents: [] as Buffer[],
    ready: new Map<string, number>(),
    checkFails: false,
  };

  const matches = (pattern: string, key: string) => pattern === '#' || pattern === key || (pattern.endsWith('.*') && key.startsWith(pattern.slice(0, -1)));

  const route = (exchange: string, routingKey: string, content: Buffer, headers: Record<string, unknown>) => {
    state.published.push({ exchange, routingKey });
    state.contents.push(content);
    for (const binding of state.bindings) {
      if (binding.exchange !== exchange || !matches(binding.pattern, routingKey)) continue;
      for (const consumer of state.queues.get(binding.queue)?.consumers ?? []) {
        consumer({ content, fields: { routingKey }, properties: { headers } });
      }
    }
  };

  const channel = () => ({
    on: () => undefined,
    checkExchange: async (exchange: string) => {
      if (!state.exchanges.has(exchange)) throw new Error('NOT_FOUND');
    },
    assertQueue: async (name: string, options: { exclusive?: boolean }) => {
      const queue = name === '' ? `amq.gen-${state.queues.size}` : name;
      state.queues.set(queue, { exclusive: options.exclusive === true, consumers: [] });
      return { queue };
    },
    bindQueue: async (queue: string, exchange: string, pattern: string) => {
      state.bindings.push({ queue, exchange, pattern });
    },
    checkQueue: async (queue: string) => {
      if (state.checkFails) throw new Error('channel closed');
      return { messageCount: state.ready.get(queue) ?? 0 };
    },
    consume: async (queue: string, onMessage: (message: Delivery | null) => void) => {
      state.queues.get(queue)?.consumers.push(onMessage);
    },
    publish: (exchange: string, routingKey: string, content: Buffer, options: { headers?: Record<string, unknown> }) => {
      route(exchange, routingKey, content, options.headers ?? {});
      return true;
    },
    waitForConfirms: async () => {
      state.confirmsAwaited += 1;
    },
  });

  return { state, channel, route };
});

vi.mock('../../../src/drivers/interop', () => ({
  loadOptional: async () => ({
    connect: async () => ({
      on: () => undefined,
      createChannel: async () => broker.channel(),
      createConfirmChannel: async () => broker.channel(),
      close: async () => {
        broker.state.closed += 1;
      },
    }),
  }),
}));

afterEach(() => {
  broker.state.exchanges.delete('late');
  broker.state.bindings.length = 0;
  broker.state.queues.clear();
  broker.state.published.length = 0;
  broker.state.contents.length = 0;
  broker.state.confirmsAwaited = 0;
  broker.state.closed = 0;
  broker.state.ready.clear();
  broker.state.checkFails = false;
});

describe('amqplibClient', () => {
  // The service's own queue keeps every message: the library listens on a queue of its own.
  it('observes through an exclusive queue of its own, leaving the service its messages', async () => {
    const serviceQueue: string[] = [];
    broker.state.queues.set('notifications', { exclusive: false, consumers: [(message) => serviceQueue.push(message!.content.toString())] });
    broker.state.bindings.push({ queue: 'notifications', exchange: 'shop', pattern: 'shop.inventory' });
    const observed: BusMessage[] = [];

    await amqplibClient({ url: 'amqp://localhost', exchange: 'shop' }).subscribe(['shop.inventory'], (message) => observed.push(message));
    broker.route('shop', 'shop.inventory', Buffer.from('{"type":"OrderConfirmed"}'), {});

    expect(observed.map((message) => new TextDecoder().decode(message.value))).toEqual(['{"type":"OrderConfirmed"}']);
    expect(serviceQueue).toEqual(['{"type":"OrderConfirmed"}']);
    const own = broker.state.bindings.find((binding) => binding.queue !== 'notifications')!;
    expect(broker.state.queues.get(own.queue)!.exclusive).toBe(true);
  });

  it('binds each topic as a routing key on the configured exchange', async () => {
    await amqplibClient({ url: 'amqp://localhost', exchange: 'shop' }).subscribe(['shop.inventory', 'shop.order.*'], () => undefined);

    expect(broker.state.bindings.map(({ exchange, pattern }) => `${exchange} ${pattern}`)).toEqual(['shop shop.inventory', 'shop shop.order.*']);
  });

  it('binds on amq.topic when no exchange is configured', async () => {
    await amqplibClient({ url: 'amqp://localhost' }).subscribe(['inventory'], () => undefined);

    expect(broker.state.bindings[0]!.exchange).toBe('amq.topic');
  });

  it('refuses to observe a service that publishes straight into a queue', async () => {
    await expect(amqplibClient({ url: 'amqp://localhost', exchange: '' }).subscribe(['inventory'], () => undefined)).rejects.toThrow(
      /straight into a queue.*steal the messages/,
    );
  });

  it('names an exchange that does not exist rather than creating it', async () => {
    await expect(amqplibClient({ url: 'amqp://localhost', exchange: 'shopp' }).subscribe(['inventory'], () => undefined)).rejects.toThrow(
      /exchange "shopp" does not exist/,
    );
    expect(broker.state.exchanges.has('shopp')).toBe(false);
  });

  it('subscribes again once a subscription failed, instead of calling itself already subscribed', async () => {
    const client = amqplibClient({ url: 'amqp://localhost', exchange: 'late' });
    await expect(client.subscribe(['orders.confirmed'], () => undefined)).rejects.toThrow(/late/);

    broker.state.exchanges.add('late');

    await expect(client.subscribe(['orders.confirmed'], () => undefined)).resolves.toBeUndefined();
  });

  it('refuses a second subscription', async () => {
    const client = amqplibClient({ url: 'amqp://localhost' });
    await client.subscribe(['inventory'], () => undefined);

    await expect(client.subscribe(['other'], () => undefined)).rejects.toThrow(/already subscribed/);
  });

  it('publishes the bytes of the value exactly as given', async () => {
    await amqplibClient({ url: 'amqp://localhost', exchange: 'shop' }).publish({
      topic: 'shop.inventory',
      key: null,
      value: new Uint8Array([0x00, 0x2a, 0xff, 0xfe]),
    });

    expect([...(broker.state.contents[0] ?? [])]).toEqual([0x00, 0x2a, 0xff, 0xfe]);
  });

  it('publishes on the exchange under the topic as routing key, and waits for the broker to confirm', async () => {
    await amqplibClient({ url: 'amqp://localhost', exchange: 'shop' }).publish({ topic: 'shop.inventory', key: new Uint8Array(Buffer.from('o-1')), value: new Uint8Array(Buffer.from('{}')) });

    expect(broker.state.published).toEqual([{ exchange: 'shop', routingKey: 'shop.inventory' }]);
    expect(broker.state.confirmsAwaited).toBe(1);
  });

  it('closes the connection it opened', async () => {
    const client = amqplibClient({ url: 'amqp://localhost' });
    await client.publish({ topic: 'inventory', key: null, value: new Uint8Array(Buffer.from('{}')) });

    await client.close();

    expect(broker.state.closed).toBe(1);
  });
});

describe('busMessageOf', () => {
  it('reads the routing key as the topic, the body as the value, the headers as text', () => {
    const message = busMessageOf({
      content: Buffer.from('{"type":"X"}'),
      fields: { routingKey: 'shop.inventory' },
      properties: { headers: { traceparent: 'tp', attempt: 2 } },
    });

    expect({ ...message, value: new TextDecoder().decode(message.value) }).toEqual({
      topic: 'shop.inventory',
      key: null,
      value: '{"type":"X"}',
      headers: { traceparent: 'tp', attempt: '2' },
    });
  });

  it('keeps a body that is not text byte for byte', () => {
    const message = busMessageOf({
      content: Buffer.from([0x00, 0x00, 0x00, 0x00, 0x2a, 0xff, 0xfe, 0xc3, 0x28]),
      fields: { routingKey: 'shop.inventory' },
      properties: {},
    });

    expect([...message.value]).toEqual([0x00, 0x00, 0x00, 0x00, 0x2a, 0xff, 0xfe, 0xc3, 0x28]);
  });
});

describe('what is still on its way on RabbitMQ', () => {
  const subscribed = async () => {
    const client = amqplibClient({ url: 'amqp://broker' });
    await client.subscribe(['customers.deleted'], () => undefined);
    return { client, queue: [...broker.state.queues.keys()][0]! };
  };

  it('is pending while the suite’s own queue holds messages not yet delivered', async () => {
    const { client, queue } = await subscribed();
    broker.state.ready.set(queue, 1);

    await expect(client.backlog!([])).resolves.toBe('pending');

    broker.state.ready.set(queue, 0);
    await expect(client.backlog!([])).resolves.toBe('drained');
  });

  it('cannot tell whether the services consumed what the suite published: their queues are theirs', async () => {
    const { client } = await subscribed();

    await expect(client.backlog!(['orders.confirmed'])).resolves.toBe('unknown');
  });

  it('cannot tell when the broker does not answer', async () => {
    const { client } = await subscribed();
    broker.state.checkFails = true;

    await expect(client.backlog!([])).resolves.toBe('unknown');
  });
});

describe('the tap of run --observe on RabbitMQ', () => {
  const ownQueue = () => broker.state.bindings.find((binding) => binding.pattern === '#')!.queue;

  it('reads every routing key of the exchange from the moment it opened, each message once, in the order delivered', async () => {
    const tap = amqplibClient({ url: 'amqp://localhost', exchange: 'shop' }).tap!();
    broker.route('shop', 'orders.confirmed', Buffer.from('{"before":true}'), {});

    await tap.open();
    broker.route('shop', 'orders.confirmed', Buffer.from('{"id":"o-1"}'), { traceparent: 'tp' });
    broker.route('shop', 'stock.reserved', Buffer.from('{"sku":"A"}'), {});

    const { messages: drained, caughtUp } = await tap.drain();
    expect(caughtUp).toBe(true);
    expect(drained.map(({ topic, partition, offset, headers }) => ({ topic, partition, offset, headers }))).toEqual([
      { topic: 'orders.confirmed', partition: 0, offset: 0, headers: { traceparent: 'tp' } },
      { topic: 'stock.reserved', partition: 0, offset: 1, headers: {} },
    ]);
    expect(await tap.drain()).toEqual({ messages: [], caughtUp: true });
  });

  it('listens on an exclusive queue of its own, leaving the services their messages', async () => {
    const tap = amqplibClient({ url: 'amqp://localhost', exchange: 'shop' }).tap!();

    await tap.open();

    expect(broker.state.queues.get(ownQueue())!.exclusive).toBe(true);
  });

  it('waits, before handing a step its messages, for its queue to have delivered what it holds', async () => {
    const tap = amqplibClient({ url: 'amqp://localhost', exchange: 'shop' }).tap!();
    await tap.open();
    broker.state.ready.set(ownQueue(), 1);
    setTimeout(() => {
      broker.route('shop', 'orders.confirmed', Buffer.from('{}'), {});
      broker.state.ready.set(ownQueue(), 0);
    }, 120);

    expect((await tap.drain()).messages.map((message) => message.topic)).toEqual(['orders.confirmed']);
  });

  it('says when its queue still held messages at the bound, so that the run can tell a message may sit on the next step', async () => {
    const tap = amqplibClient({ url: 'amqp://localhost', exchange: 'shop' }).tap!({ drainBoundMs: 60 });
    await tap.open();
    broker.state.ready.set(ownQueue(), 1);

    expect((await tap.drain()).caughtUp).toBe(false);
  });

  it('refuses, with the reason, a bus whose service publishes straight into a queue', async () => {
    await expect(amqplibClient({ url: 'amqp://localhost', exchange: '' }).tap!().open()).rejects.toThrow(/straight into a queue/);
  });

  it('opens again once an opening failed, closing the connection that opening made', async () => {
    const tap = amqplibClient({ url: 'amqp://localhost', exchange: 'late' }).tap!();
    await expect(tap.open()).rejects.toThrow(/late/);
    expect(broker.state.closed).toBe(1);

    broker.state.exchanges.add('late');

    await expect(tap.open()).resolves.toBeUndefined();
  });

  it('closes the connection it opened for itself', async () => {
    const tap = amqplibClient({ url: 'amqp://localhost', exchange: 'shop' }).tap!();
    await tap.open();

    await tap.close();

    expect(broker.state.closed).toBe(1);
  });
});
