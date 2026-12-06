import { afterEach, describe, expect, it } from 'vitest';
import { Events, MessageEvent } from '../../../src/runtime/use-cases/event';
import { forgetEvents } from '../../../src/runtime/systems/event-transport';

afterEach(() => forgetEvents());

describe('Events.message', () => {
  it('declares an event by its address, the topic and the event on the wire', () => {
    const orderConfirmed = Events.message<{ orderId: string }>({ topic: 'inventory', event: 'OrderConfirmed', factory: 'orders' });

    expect(orderConfirmed).toBeInstanceOf(MessageEvent);
    expect([orderConfirmed.topic, orderConfirmed.event, orderConfirmed.factory]).toEqual(['inventory', 'OrderConfirmed', 'orders']);
  });

  // Kafka only keeps the order of messages within a partition, and the key picks it.
  it('gives the partition key its function reads from the payload, and none without one', () => {
    const keyed = Events.message<{ orderId: string }>({ topic: 'inventory', event: 'OrderConfirmed', key: (payload) => payload.orderId });
    const unkeyed = Events.message<{ orderId: string }>({ topic: 'inventory', event: 'OrderCancelled' });

    expect(keyed.keyOf({ orderId: 'o-1' })).toBe('o-1');
    expect(unkeyed.keyOf({ orderId: 'o-1' })).toBeUndefined();
  });

  it('is refused without its topic', () => {
    expect(() => Events.message({ event: 'OrderConfirmed' } as never)).toThrow(
      "The event \"OrderConfirmed\" does not say its topic: write Events.message({ topic: '…', event: 'OrderConfirmed' }).",
    );
  });

  it('is refused without its event', () => {
    expect(() => Events.message({ topic: 'inventory' } as never)).toThrow(
      "An event of the topic \"inventory\" does not say its event: write Events.message({ topic: 'inventory', event: '…' }).",
    );
  });
});
