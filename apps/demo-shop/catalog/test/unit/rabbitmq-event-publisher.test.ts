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

describe('announcing catalog events on RabbitMQ', () => {
  it('publishes the event on the exchange under its routing key, persistent, and waits for the broker', async () => {
    const { channel, steps } = fakeChannel();
    const event = { type: 'PriceChanged', payload: { sku: 'mug-blue', price: 1490, previousPrice: 1290 } } as const;

    await new RabbitMqEventPublisher(channel, 'shop', 'shop.catalog').publish(event);

    expect(steps).toEqual([`publish shop shop.catalog ${JSON.stringify(event)} persistent=true`, 'confirmed']);
  });
});
