import type { ConfirmChannel } from 'amqplib';

import type { OrderEvent, OrderEventPublisher } from './order-events.ts';

export class RabbitMqEventPublisher implements OrderEventPublisher {
  private readonly channel: ConfirmChannel;
  private readonly exchange: string;
  private readonly routingKey: string;

  constructor(channel: ConfirmChannel, exchange: string, routingKey: string) {
    this.channel = channel;
    this.exchange = exchange;
    this.routingKey = routingKey;
  }

  // Persistent and confirmed: the cancellation is answered once the broker holds the event.
  async publish(event: OrderEvent): Promise<void> {
    this.channel.publish(this.exchange, this.routingKey, Buffer.from(JSON.stringify(event)), {
      persistent: true,
      contentType: 'application/json',
    });
    await this.channel.waitForConfirms();
  }
}
