import type { Producer } from 'kafkajs';

import type { ShippingEvent, ShippingEventPublisher } from './shipment.ts';

export class KafkaEventPublisher implements ShippingEventPublisher {
  private readonly producer: Producer;
  private readonly topic: string;

  constructor(producer: Producer, topic: string) {
    this.producer = producer;
    this.topic = topic;
  }

  // Keyed by order: every event of one order lands on the same partition, in order.
  async publish(event: ShippingEvent): Promise<void> {
    await this.producer.send({
      topic: this.topic,
      messages: [{ key: event.payload.orderId, value: JSON.stringify(event) }],
    });
  }
}
