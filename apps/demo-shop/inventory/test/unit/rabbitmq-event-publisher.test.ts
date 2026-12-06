import type { ConfirmChannel } from 'amqplib';
import { describe, expect, it } from 'vitest';

import { RabbitMqEventPublisher } from '../../src/rabbitmq-event-publisher.ts';

function fakeChannel() {
  const steps: string[] = [];
  const channel = {
    publish: (exchange: string, routingKey: string, content: Buffer, options: { persistent?: boolean }) => {
      steps.push(`publish ${exchange} ${routingKey} ${content.toString()} persistent=${options.persistent}`);
      return true;
    },
    waitForConfirms: async () => {
      steps.push('confirmed');
    },
  };
  return { channel: channel as unknown as ConfirmChannel, steps };
}

describe('announcing inventory events on RabbitMQ', () => {
  it('publishes the event on the exchange under its routing key, persistent, and waits for the broker', async () => {
    const { channel, steps } = fakeChannel();
    const event = { type: 'OrderConfirmed', payload: { orderId: 'o-1', customer: 'c', sku: 's', quantity: 1 } } as const;

    await new RabbitMqEventPublisher(channel, 'shop', 'shop.inventory').publish(event);

    expect(steps).toEqual([`publish shop shop.inventory ${JSON.stringify(event)} persistent=true`, 'confirmed']);
  });
});
