import { describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { MessageTouches } from '../../../../src/runtime/observation/touches/message-touches';

const MAX_TEXT = 65536;
const bytes = (text: string) => new TextEncoder().encode(text);

/** A tap on a broker: what the test publishes waits until the next drain. */
function fakeTap() {
  let pending: Adapters.ObservedMessage[] = [];
  let opened = 0;
  let caughtUp = true;
  const tap: Adapters.BusTap = {
    async open() {
      opened += 1;
    },
    async drain() {
      const drained = pending;
      pending = [];
      return { messages: drained, caughtUp };
    },
    async close() {},
  };
  return {
    tap,
    opened: () => opened,
    lagBehind: () => void (caughtUp = false),
    publish: (message: Partial<Adapters.ObservedMessage> & { topic: string; value: Uint8Array }) =>
      pending.push({ key: null, partition: 0, offset: pending.length, ...message }),
  };
}

const shop = (topic: string) => `shop.${topic}`;

describe('the messages a step sent on the broker, on any topic', () => {
  it('says each message of the step, its value read as JSON, under the declared topic it travels on', async () => {
    const { tap, publish } = fakeTap();
    const touches = new MessageTouches(() => [{ name: 'default', tap, topicName: shop }], () => ['bus:orders'], MAX_TEXT);

    await touches.start();
    publish({ topic: 'shop.orders', partition: 2, key: bytes('o-1'), headers: { type: 'OrderCancelled' }, value: bytes('{"type":"OrderCancelled","payload":{"orderId":"o-1"}}') });

    expect(await touches.next()).toEqual([
      {
        kind: 'message',
        topic: 'shop.orders',
        partition: 2,
        key: 'o-1',
        headers: { type: 'OrderCancelled' },
        value: { type: 'OrderCancelled', payload: { orderId: 'o-1' } },
        encoding: 'json',
        systemKey: 'bus:orders',
      },
    ]);
  });

  it('says that a message with no value is a deletion', async () => {
    const { tap, publish } = fakeTap();
    const touches = new MessageTouches(() => [{ name: 'default', tap, topicName: shop }], () => [], MAX_TEXT);

    await touches.start();
    publish({ topic: 'shop.orders', key: bytes('o-1'), value: new Uint8Array(), deleted: true });

    expect(await touches.next()).toEqual([{ kind: 'message', topic: 'shop.orders', partition: 0, key: 'o-1', value: null, encoding: 'deletion' }]);
  });

  it('reads a value as text, as Confluent Avro with its schema, or as bytes', async () => {
    const { tap, publish } = fakeTap();
    const touches = new MessageTouches(() => [{ name: 'default', tap, topicName: shop }], () => [], MAX_TEXT);

    await touches.start();
    publish({ topic: 'audit', value: bytes('order o-1 cancelled') });
    publish({ topic: 'readings', value: new Uint8Array([0, 0, 0, 0, 7, 2, 4]) });
    publish({ topic: 'raw', value: new Uint8Array([255, 254]) });

    expect((await touches.next()).map((touch) => (touch.kind === 'message' ? [touch.encoding, touch.value] : []))).toEqual([
      ['text', 'order o-1 cancelled'],
      ['avro', { schemaId: 7, base64: 'AgQ=' }],
      ['bytes', '//4='],
    ]);
  });

  it('opens each tap once, and leaves out what the broker held before the scenario', async () => {
    const { tap, publish, opened } = fakeTap();
    const touches = new MessageTouches(() => [{ name: 'default', tap, topicName: shop }], () => [], MAX_TEXT);

    publish({ topic: 'shop.orders', value: bytes('{}') });
    await touches.start();
    await touches.start();

    expect(opened()).toBe(1);
    expect(await touches.next()).toEqual([]);
  });

  it('cuts a text longer than the limit', async () => {
    const { tap, publish } = fakeTap();
    const touches = new MessageTouches(() => [{ name: 'default', tap, topicName: shop }], () => [], 4);

    await touches.start();
    publish({ topic: 'audit', value: bytes('order o-1 cancelled') });

    expect((await touches.next()).map((touch) => (touch.kind === 'message' ? touch.value : undefined))).toEqual(['orde… (19 characters)']);
  });

  it('cuts a JSON value longer than the limit as a text, as it cuts a text', async () => {
    const { tap, publish } = fakeTap();
    const touches = new MessageTouches(() => [{ name: 'default', tap, topicName: shop }], () => [], 4);

    await touches.start();
    publish({ topic: 'audit', value: bytes('{"id":"o-1"}') });

    expect((await touches.next()).map((touch) => (touch.kind === 'message' ? [touch.encoding, touch.value] : undefined))).toEqual([['text', '{"id… (12 characters)']]);
  });
});

describe('a bus the tap cannot follow', () => {
  const refusing: Adapters.BusTap = {
    open: async () => {
      throw new Error('The bus is configured on the default exchange ("")');
    },
    drain: async () => ({ messages: [], caughtUp: true }),
    close: async () => undefined,
  };

  it('is said with its reason, and leaves the other buses observed', async () => {
    const { tap, publish } = fakeTap();
    const touches = new MessageTouches(
      () => [{ name: 'events', tap: refusing, topicName: shop }, { name: 'default', tap, topicName: shop }],
      () => [],
      MAX_TEXT,
    );

    await touches.start();
    publish({ topic: 'audit', value: bytes('{}') });

    expect((await touches.next()).map((touch) => touch.kind)).toEqual(['message']);
    expect(touches.unwatched()).toEqual(['bus events: The bus is configured on the default exchange ("")']);
  });

  it('is tried once for the whole run, not at every scenario', async () => {
    let tried = 0;
    const counted: Adapters.BusTap = { ...refusing, open: () => ((tried += 1), refusing.open()) };
    const touches = new MessageTouches(() => [{ name: 'events', tap: counted, topicName: shop }], () => [], MAX_TEXT);

    await touches.start();
    await touches.start();

    expect(tried).toBe(1);
  });
});

describe('a bus the tap could not catch up with at the end of a step', () => {
  it('is said for the scenario, since its message may sit on the step after', async () => {
    const { tap, lagBehind } = fakeTap();
    const touches = new MessageTouches(() => [{ name: 'default', tap, topicName: shop }], () => [], MAX_TEXT);

    await touches.start();
    lagBehind();
    await touches.next();

    expect(touches.unwatched()).toEqual(['bus default: not caught up with the broker at the end of a step; a message may sit on the step after']);
  });

  it('is forgotten at the next scenario', async () => {
    const { tap, lagBehind } = fakeTap();
    const touches = new MessageTouches(() => [{ name: 'default', tap, topicName: shop }], () => [], MAX_TEXT);
    await touches.start();
    lagBehind();
    await touches.next();

    await touches.start();

    expect(touches.unwatched()).toEqual([]);
  });
});

describe('the taps of the buses of the infra, for a whole run', () => {
  const bus = (tap: Adapters.BusTap | undefined) => ({ tap: () => tap, topicName: (topic: string) => `shop.${topic}` });

  it('takes one tap per bus for the whole run, and leaves out a bus that has none', async () => {
    const { BusTaps } = await import('../../../../src/runtime/observation/touches/message-touches');
    const { tap } = fakeTap();
    let created = 0;
    const kafka = { ...bus(tap), tap: () => ((created += 1), tap) };
    const taps = new BusTaps(() => ({ default: kafka, events: bus(undefined) }));

    taps.buses();
    const buses = taps.buses();

    expect(created).toBe(1);
    expect(buses.map((tapped) => [tapped.name, tapped.topicName('orders')])).toEqual([['default', 'shop.orders']]);
  });

  it('closes every tap it took, at the end of the run', async () => {
    const { BusTaps } = await import('../../../../src/runtime/observation/touches/message-touches');
    let closed = 0;
    const tap: Adapters.BusTap = { open: async () => undefined, drain: async () => ({ messages: [], caughtUp: true }), close: async () => void (closed += 1) };
    const taps = new BusTaps(() => ({ default: bus(tap) }));

    taps.buses();
    await taps.close();

    expect(closed).toBe(1);
  });
});
