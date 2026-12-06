import type { ConfirmChannel } from 'amqplib';

import type { ShippingEvent, ShippingEventPublisher } from './shipment.ts';

export class RabbitMqEventPublisher implements ShippingEventPublisher {
  private readonly channel: ConfirmChannel;
  private readonly exchange: string;
  private readonly routingKey: string;

  constructor(channel: ConfirmChannel, exchange: string, routingKey: string) {
    this.channel = channel;
    this.exchange = exchange;
    this.routingKey = routingKey;
  }

  // Persistent and confirmed: the hand-over is answered once the broker holds the event.
  async publish(event: ShippingEvent): Promise<void> {
    this.channel.publish(this.exchange, this.routingKey, Buffer.from(JSON.stringify(event)), {
      persistent: true,
      contentType: 'application/json',
    });
    await this.channel.waitForConfirms();
  }
}
