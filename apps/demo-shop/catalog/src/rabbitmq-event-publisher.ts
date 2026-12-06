import type { ConfirmChannel } from 'amqplib';

import type { CatalogEvent, CatalogEventPublisher } from './product.ts';

export class RabbitMqEventPublisher implements CatalogEventPublisher {
  private readonly channel: ConfirmChannel;
  private readonly exchange: string;
  private readonly routingKey: string;

  constructor(channel: ConfirmChannel, exchange: string, routingKey: string) {
    this.channel = channel;
    this.exchange = exchange;
    this.routingKey = routingKey;
  }

  // Persistent and confirmed: the change is answered once the broker holds the event.
  async publish(event: CatalogEvent): Promise<void> {
    this.channel.publish(this.exchange, this.routingKey, Buffer.from(JSON.stringify(event)), {
      persistent: true,
      contentType: 'application/json',
    });
    await this.channel.waitForConfirms();
  }
}
