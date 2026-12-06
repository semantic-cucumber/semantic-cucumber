import type { Channel } from 'amqplib';

import type { EventFeed } from './event-feed.ts';

export class RabbitMqEventFeed implements EventFeed {
  private readonly channel: Channel;
  private readonly exchange: string;
  private readonly routingKeys: readonly string[];
  private readonly queue: string;

  constructor(channel: Channel, exchange: string, routingKeys: readonly string[], queue: string) {
    this.channel = channel;
    this.exchange = exchange;
    this.routingKeys = routingKeys;
    this.queue = queue;
  }

  // A durable queue of its own, bound to the exchange once per topic: the services publish to the exchange,
  // never into this queue, so other consumers (the test suite) can listen beside it.
  async start(handle: (message: string) => Promise<void>): Promise<void> {
    await this.channel.assertExchange(this.exchange, 'topic', { durable: true });
    await this.channel.assertQueue(this.queue, { durable: true });
    for (const routingKey of this.routingKeys) await this.channel.bindQueue(this.queue, this.exchange, routingKey);
    // One at a time, acknowledged after handling: a failure is redelivered, in order.
    await this.channel.prefetch(1);
    await this.channel.consume(this.queue, (delivered) => {
      if (delivered === null) return;
      handle(delivered.content.toString()).then(
        () => this.channel.ack(delivered),
        () => this.channel.nack(delivered, false, true),
      );
    });
  }
}
