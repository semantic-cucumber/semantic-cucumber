import { afterEach, describe, expect, it } from 'vitest';
import { Messages, Message } from '../../../src/runtime/use-cases/event';
import { forgetEvents } from '../../../src/runtime/systems/event-transport';

afterEach(() => forgetEvents());

describe('Messages.create', () => {
  it('declares a message by its address, the topic and the message on the wire', () => {
    const orderConfirmed = Messages.create<{ orderId: string }>({ topic: 'inventory', name: 'OrderConfirmed', factory: 'orders' });

    expect(orderConfirmed).toBeInstanceOf(Message);
    expect([orderConfirmed.topic, orderConfirmed.name, orderConfirmed.factory]).toEqual(['inventory', 'OrderConfirmed', 'orders']);
  });

  // Kafka only keeps the order of messages within a partition, and the key picks it.
  it('gives the partition key its function reads from the payload, and none without one', () => {
    const keyed = Messages.create<{ orderId: string }>({ topic: 'inventory', name: 'OrderConfirmed', key: (payload) => payload.orderId });
    const unkeyed = Messages.create<{ orderId: string }>({ topic: 'inventory', name: 'OrderCancelled' });

    expect(keyed.keyOf({ orderId: 'o-1' })).toBe('o-1');
    expect(unkeyed.keyOf({ orderId: 'o-1' })).toBeUndefined();
  });

  it('is refused without its topic', () => {
    expect(() => Messages.create({ name: 'OrderConfirmed' } as never)).toThrow(
      "The message \"OrderConfirmed\" does not say its topic: write Messages.create({ topic: '…', name: 'OrderConfirmed' }).",
    );
  });

  it('is refused without its message', () => {
    expect(() => Messages.create({ topic: 'inventory' } as never)).toThrow(
      "A message of the topic \"inventory\" does not say its name: write Messages.create({ topic: 'inventory', name: '…' }).",
    );
  });
});
