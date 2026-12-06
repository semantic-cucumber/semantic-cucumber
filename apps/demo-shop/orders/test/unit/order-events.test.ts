import { describe, expect, it } from 'vitest';

import { LazyEventPublisher, type OrderEvent, type OrderEventPublisher } from '../../src/order-events.ts';

const cancelled: OrderEvent = { type: 'OrderCancelled', payload: { orderId: 'o-1', customer: 'alice@demo-shop.test' } };

function broker() {
  const published: OrderEvent[] = [];
  let connections = 0;
  let failing = false;
  const connect = async (): Promise<OrderEventPublisher> => {
    connections += 1;
    if (failing) throw new Error('broker down');
    return { publish: async (event) => void published.push(event) };
  };
  return { published, connect, connections: () => connections, fail: (value: boolean) => (failing = value) };
}

describe('announcing order events', () => {
  it('connects to the broker on the first event, not before, and once', async () => {
    const fake = broker();
    const publisher = new LazyEventPublisher(fake.connect);
    expect(fake.connections()).toBe(0);

    await publisher.publish(cancelled);
    await publisher.publish(cancelled);

    expect(fake.connections()).toBe(1);
    expect(fake.published).toEqual([cancelled, cancelled]);
  });

  it('tries to connect again on the next event after a failed connection', async () => {
    const fake = broker();
    const publisher = new LazyEventPublisher(fake.connect);
    fake.fail(true);
    await expect(publisher.publish(cancelled)).rejects.toThrow('broker down');

    fake.fail(false);
    await publisher.publish(cancelled);

    expect(fake.published).toEqual([cancelled]);
  });

  it('connects at start-up when the broker answers, and does not connect again for the first event', async () => {
    const fake = broker();
    const publisher = new LazyEventPublisher(fake.connect);

    expect(await publisher.warmUp()).toBe(true);
    await publisher.publish(cancelled);

    expect(fake.connections()).toBe(1);
  });

  it('starts without the broker, and connects on the first event once it answers', async () => {
    const fake = broker();
    const publisher = new LazyEventPublisher(fake.connect);
    fake.fail(true);

    expect(await publisher.warmUp()).toBe(false);
    fake.fail(false);
    await publisher.publish(cancelled);

    expect(fake.published).toEqual([cancelled]);
  });
});
