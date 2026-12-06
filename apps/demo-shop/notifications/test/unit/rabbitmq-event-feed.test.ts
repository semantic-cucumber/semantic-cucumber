import type { Channel, ConsumeMessage } from 'amqplib';
import { describe, expect, it } from 'vitest';

import { RabbitMqEventFeed } from '../../src/rabbitmq-event-feed.ts';

function fakeChannel() {
  const steps: string[] = [];
  let deliver: (message: ConsumeMessage | null) => void = () => undefined;
  const channel = {
    assertExchange: async (exchange: string, type: string) => void steps.push(`exchange ${exchange} ${type}`),
    assertQueue: async (queue: string) => void steps.push(`queue ${queue}`),
    bindQueue: async (queue: string, exchange: string, key: string) => void steps.push(`bind ${queue} ${exchange} ${key}`),
    prefetch: async (count: number) => void steps.push(`prefetch ${count}`),
    consume: async (_queue: string, onMessage: (message: ConsumeMessage | null) => void) => {
      deliver = onMessage;
    },
    ack: (message: ConsumeMessage) => void steps.push(`ack ${message.content.toString()}`),
    nack: (message: ConsumeMessage, _allUpTo: boolean, requeue: boolean) => void steps.push(`nack ${message.content.toString()} requeue=${requeue}`),
  };
  const deliverText = (text: string) => deliver({ content: Buffer.from(text) } as ConsumeMessage);
  return { channel: channel as unknown as Channel, steps, deliverText };
}

const settled = () => new Promise((resolve) => setImmediate(resolve));

describe('reading announcements from RabbitMQ', () => {
  it('binds a queue of its own to the exchange, once per topic as routing key', async () => {
    const { channel, steps } = fakeChannel();

    await new RabbitMqEventFeed(channel, 'shop', ['shop.inventory', 'shop.customers'], 'notifications').start(async () => undefined);

    expect(steps).toEqual([
      'exchange shop topic',
      'queue notifications',
      'bind notifications shop shop.inventory',
      'bind notifications shop shop.customers',
      'prefetch 1',
    ]);
  });

  it('acknowledges an announcement once handled', async () => {
    const { channel, steps, deliverText } = fakeChannel();
    const handled: string[] = [];
    await new RabbitMqEventFeed(channel, 'shop', ['k'], 'q').start(async (message) => void handled.push(message));

    deliverText('{"type":"OrderConfirmed"}');
    await settled();

    expect(handled).toEqual(['{"type":"OrderConfirmed"}']);
    expect(steps.at(-1)).toBe('ack {"type":"OrderConfirmed"}');
  });

  it('hands a failed announcement back to the broker, to be delivered again', async () => {
    const { channel, steps, deliverText } = fakeChannel();
    await new RabbitMqEventFeed(channel, 'shop', ['k'], 'q').start(async () => {
      throw new Error('mail provider down');
    });

    deliverText('{"type":"OrderConfirmed"}');
    await settled();

    expect(steps.at(-1)).toBe('nack {"type":"OrderConfirmed"} requeue=true');
  });
});
