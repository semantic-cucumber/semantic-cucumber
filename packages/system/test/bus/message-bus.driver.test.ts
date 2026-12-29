import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { describe, expect, it } from 'vitest';
import { MessageBusDriver, topicMatches, TopicObservable } from '../../src/bus/message-bus.driver';
import { fakeBus } from '../support/fake-bus';
import { BUS_ASSIGNMENT_BOUND_MS, type BusBacklog, type BusClient } from '../../src/bus/clients/message-bus-client';
import { SENT_TO_SERVICE_CHANNEL } from '../../src/core/sent-to-service';

const envelope = (type: string) => ({ type, payload: {} });
const text = (bytes: Uint8Array | null | undefined) => (bytes === null || bytes === undefined ? bytes : new TextDecoder().decode(bytes));

function journalOf(driver: MessageBusDriver, topic: string): TopicObservable<string> {
  return new TopicObservable(`bus:${topic}`, () => driver.collected(topic), (message) => message.json<{ type: string }>().type);
}

describe('MessageBusDriver', () => {
  it('passes the headers along without mixing them into the value', async () => {
    const { client, published } = fakeBus();

    await MessageBusDriver.of(client).publish('shipping', { type: 'X' }, null, { traceparent: 'tp' });

    expect(published[0]!.headers).toEqual({ traceparent: 'tp' });
    expect(text(published[0]!.value)).toBe('{"type":"X"}');
  });

  it('announces what it published, for whoever measures what the service receives', async () => {
    const { client } = fakeBus();
    const announced: unknown[] = [];
    const listener = (message: unknown) => announced.push(message);
    subscribe(SENT_TO_SERVICE_CHANNEL, listener);
    try {
      await MessageBusDriver.of(client).publish('orders', { type: 'OrderCancelled' });
    } finally {
      unsubscribe(SENT_TO_SERVICE_CHANNEL, listener);
    }

    expect(announced).toEqual([{ kind: 'bus', topic: 'orders', payload: { type: 'OrderCancelled' } }]);
  });

  it('serializes a payload to JSON, writes text as UTF-8, and leaves bytes as they are', async () => {
    const { client, published } = fakeBus();
    const driver = MessageBusDriver.of(client);

    await driver.publish('shipping', { type: 'X' });
    await driver.publish('shipping', 'déjà du texte');
    await driver.publish('shipping', new Uint8Array([0x00, 0xff, 0xfe]));

    expect(published.slice(0, 2).map((message) => text(message.value))).toEqual(['{"type":"X"}', 'déjà du texte']);
    expect([...published[2]!.value]).toEqual([0x00, 0xff, 0xfe]);
  });

  it('writes a text key as UTF-8, and leaves a key in bytes as it is', async () => {
    const { client, published } = fakeBus();
    const driver = MessageBusDriver.of(client);

    await driver.publish('orders', {}, 'o-1');
    await driver.publish('orders', {}, new Uint8Array([0x00, 0xff]));
    await driver.publish('orders', {});

    expect(text(published[0]!.key)).toBe('o-1');
    expect([...published[1]!.key!]).toEqual([0x00, 0xff]);
    expect(published[2]!.key).toBeNull();
  });

  // The prefix belongs to the deployment: a view names `shipping`, the driver makes it real.
  it('prefixes the topics when subscribing as when publishing', async () => {
    const { client, published, subscriptions } = fakeBus();
    const driver = MessageBusDriver.of(client, { topicPrefix: 'staging.shop' });

    driver.watch(['shipping', 'orderNotification']);
    await driver.open();
    await driver.publish('shipping', envelope('ShipmentCreated'));

    expect(subscriptions).toEqual([['staging.shop.shipping', 'staging.shop.orderNotification']]);
    expect(published[0]!.topic).toBe('staging.shop.shipping');
  });

  it('opens a single subscription for the topics of every view, each topic once', async () => {
    const { client, subscriptions } = fakeBus();
    const driver = MessageBusDriver.of(client);

    driver.watch(['shipping', 'orderNotification']);
    driver.watch(['orderNotification']);
    await driver.open();
    await driver.open();

    expect(subscriptions).toEqual([['shipping', 'orderNotification']]);
  });

  it('subscribes again once a subscription failed, instead of taking itself for subscribed', async () => {
    const { client, subscriptions } = fakeBus();
    let refusals = 1;
    const flaky: BusClient = {
      ...client,
      async subscribe(topics, onMessage) {
        if (refusals-- > 0) throw new Error('broker unreachable');
        await client.subscribe(topics, onMessage);
      },
    };
    const driver = MessageBusDriver.of(flaky);
    driver.watch(['shipping']);
    await expect(driver.open()).rejects.toThrow('broker unreachable');

    await driver.open();

    expect(subscriptions).toEqual([['shipping']]);
  });

  it('opens nothing when no view declared a topic', async () => {
    const { client, subscriptions } = fakeBus();

    await MessageBusDriver.of(client).open();

    expect(subscriptions).toEqual([]);
  });

  // A topic watched after the subscription would miss what was published before it.
  it('refuses a new topic once the subscription is open, naming it', async () => {
    const { client } = fakeBus();
    const driver = MessageBusDriver.of(client);
    driver.watch(['shipping']);
    await driver.open();

    expect(() => driver.watch(['shipping'])).not.toThrow();
    expect(() => driver.watch(['late'])).toThrow(/topic late comes too late/);
  });

  it('closes the client it was given', async () => {
    const { client, wasClosed } = fakeBus();

    await MessageBusDriver.of(client).close();

    expect(wasClosed()).toBe(true);
  });

  describe('the journal of a topic', () => {
    it('only gives the messages seen since the mark', async () => {
      const { client } = fakeBus();
      const driver = MessageBusDriver.of(client);
      driver.watch(['shipping']);
      await driver.open();
      await driver.publish('shipping', envelope('Before'));

      const journal = journalOf(driver, 'shipping');
      const mark = await journal.mark();
      await driver.publish('shipping', envelope('During'));

      expect(await journal.since(mark)).toEqual(['During']);
    });

    it('ignores what was published on another topic', async () => {
      const { client } = fakeBus();
      const driver = MessageBusDriver.of(client, { topicPrefix: 'shop' });
      driver.watch(['shipping', 'orderNotification']);
      await driver.open();

      const journal = journalOf(driver, 'shipping');
      const mark = await journal.mark();
      await driver.publish('orderNotification', envelope('Elsewhere'));

      expect(await journal.since(mark)).toEqual([]);
    });

    it('gathers the routing keys an AMQP pattern covers', async () => {
      const { client } = fakeBus();
      const driver = MessageBusDriver.of(client, { topicPrefix: 'shop' });
      driver.watch(['order.*']);
      await driver.open();

      const journal = journalOf(driver, 'order.*');
      const mark = await journal.mark();
      await driver.publish('order.confirmed', envelope('OrderConfirmed'));
      await driver.publish('order.shortage', envelope('StockShortage'));

      expect(await journal.since(mark)).toEqual(['OrderConfirmed', 'StockShortage']);
    });

    // Emptying during an observation fails the delta rather than falsifying it.
    it('refuses to measure when the collector was emptied in between', async () => {
      const { client } = fakeBus();
      const driver = MessageBusDriver.of(client);
      driver.watch(['shipping']);
      await driver.open();
      await driver.publish('shipping', envelope('Before'));

      const journal = journalOf(driver, 'shipping');
      const mark = await journal.mark();
      driver.reset();

      await expect(journal.since(mark)).rejects.toThrowError(/cleared during the observation/);
    });
  });
});

/** A clock the test moves: every wait advances it, and is noted. */
function fakeClock() {
  const waits: number[] = [];
  let time = 0;
  return { waits, now: () => time, wait: async (ms: number) => void ((time += ms), waits.push(ms)) };
}

/** A bus that answers the backlog questions in turn, then its last answer for good. */
function busAnswering(...answers: BusBacklog[]) {
  const { client } = fakeBus();
  const asked: string[][] = [];
  const answering: BusClient = {
    ...client,
    backlog: async (published) => {
      asked.push([...published]);
      return answers.length > 1 ? answers.shift()! : answers[0]!;
    },
  };
  return { client: answering, asked };
}

async function openOn(client: BusClient, options = {}): Promise<MessageBusDriver> {
  const driver = MessageBusDriver.of(client, options);
  driver.watch(['orders']);
  await driver.open();
  return driver;
}

describe('MessageBusDriver.settle', () => {
  it('reads the last journal at once when nothing is on its way', async () => {
    const { client, asked } = busAnswering('drained');
    const clock = fakeClock();

    await expect((await openOn(client)).settle(500, clock)).resolves.toBe('settled');

    expect(asked).toHaveLength(1);
    expect(clock.waits).toEqual([]);
  });

  it('waits while messages are on their way, and stops as soon as they arrived', async () => {
    const { client, asked } = busAnswering('pending', 'pending', 'drained');
    const clock = fakeClock();

    await expect((await openOn(client)).settle(500, clock)).resolves.toBe('settled');

    expect(asked).toHaveLength(3);
    expect(clock.waits).toEqual([25, 25]);
  });

  it('gives up at its bound, and says it was late', async () => {
    const { client } = busAnswering('pending');
    const clock = fakeClock();

    await expect((await openOn(client)).settle(100, clock)).resolves.toBe('late');

    expect(clock.now()).toBe(100);
  });

  it('asks about the real topics the suite published to in this scenario only', async () => {
    const { client, asked } = busAnswering('drained');
    const driver = await openOn(client, { topicPrefix: 'shop' });
    await driver.publish('stale', {});
    driver.forgetPublished();
    await driver.publish('orders', {});

    await driver.settle(500, fakeClock());

    expect(asked[0]).toEqual(['shop.orders']);
  });

  it('waits past its bound while a topic is being assigned, and stops as soon as it is read', async () => {
    const { client } = busAnswering(...Array<BusBacklog>(8).fill('assigning'), 'drained');
    const clock = fakeClock();

    await expect((await openOn(client)).settle(100, clock)).resolves.toBe('settled');

    expect(clock.now()).toBe(200);
  });

  it('keeps waiting past its bound for the messages of a topic it saw being assigned', async () => {
    const { client } = busAnswering(...Array<BusBacklog>(4).fill('assigning'), ...Array<BusBacklog>(8).fill('pending'), 'drained');
    const clock = fakeClock();

    await expect((await openOn(client)).settle(100, clock)).resolves.toBe('settled');

    expect(clock.now()).toBe(300);
  });

  it('waits for the services no longer than its bound, though it saw a topic being assigned', async () => {
    const { client } = busAnswering('assigning', 'assigning', 'consuming');
    const driver = await openOn(client);
    await driver.publish('orders', {});
    const clock = fakeClock();

    await expect(driver.settle(100, clock)).resolves.toBe('settled');

    expect(clock.now()).toBe(100);
  });

  it('gives up a topic still being assigned once the assignment bound is past too, and says it was late', async () => {
    const { client } = busAnswering('assigning');
    const clock = fakeClock();

    await expect((await openOn(client)).settle(100, clock)).resolves.toBe('late');

    expect(clock.now()).toBe(100 + BUS_ASSIGNMENT_BOUND_MS);
  });

  it('waits for the services to consume what the suite published, without calling it late at the bound', async () => {
    const { client } = busAnswering('consuming');
    const driver = await openOn(client);
    await driver.publish('orders', {});
    const clock = fakeClock();

    await expect(driver.settle(100, clock)).resolves.toBe('settled');

    expect(clock.now()).toBe(100);
  });

  it('gives a bus that cannot tell the whole bound, a message of the service being perhaps on its way', async () => {
    const driver = await openOn(busAnswering('unknown').client);
    const clock = fakeClock();

    await expect(driver.settle(500, clock)).resolves.toBe('unverified');

    expect(clock.waits).toEqual([500]);
  });

  it('waits no longer than the bound for a bus that could tell, then could not', async () => {
    const driver = await openOn(busAnswering('pending', 'pending', 'unknown').client);
    const clock = fakeClock();

    await driver.settle(500, clock);

    expect(clock.now()).toBe(500);
  });

  it('asks nothing of a bus neither subscribed nor published to', async () => {
    const { client, asked } = busAnswering('pending');

    await expect(MessageBusDriver.of(client).settle(500, fakeClock())).resolves.toBe('settled');

    expect(asked).toEqual([]);
  });
});

describe('topicMatches', () => {
  it('compares plain topics for equality', () => {
    expect(topicMatches('shop.inventory', 'shop.inventory')).toBe(true);
    expect(topicMatches('shop.inventory', 'shop.inventory.eu')).toBe(false);
  });

  it('lets * stand for exactly one word', () => {
    expect(topicMatches('shop.*', 'shop.inventory')).toBe(true);
    expect(topicMatches('shop.*', 'shop.inventory.eu')).toBe(false);
    expect(topicMatches('shop.*', 'shop')).toBe(false);
  });

  it('lets # stand for zero or more words', () => {
    expect(topicMatches('shop.#', 'shop')).toBe(true);
    expect(topicMatches('shop.#', 'shop.inventory.eu')).toBe(true);
    expect(topicMatches('#.eu', 'shop.inventory.eu')).toBe(true);
    expect(topicMatches('shop.#.eu', 'shop.us')).toBe(false);
  });
});

describe('a deletion on a topic', () => {
  it('reads as null, the decode of the view not being asked for a content it does not have', async () => {
    const decoded: string[] = [];
    const journal = new TopicObservable(
      'bus:orders',
      () => [{ topic: 'orders', key: new TextEncoder().encode('o-1'), value: new Uint8Array(), deleted: true }],
      (message) => decoded.push(message.text()),
    );

    expect(await journal.since({ at: 0 })).toEqual([null]);
    expect(decoded).toEqual([]);
  });
});
