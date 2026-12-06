import type { Producer } from 'kafkajs';

import type { OrderEvent, OrderEventPublisher } from './order-events.ts';

export class KafkaEventPublisher implements OrderEventPublisher {
  private readonly producer: Producer;
  private readonly topic: string;

  constructor(producer: Producer, topic: string) {
    this.producer = producer;
    this.topic = topic;
  }

  // Keyed by order: every event of one order lands on the same partition, in order.
  async publish(event: OrderEvent): Promise<void> {
    await this.producer.send({
      topic: this.topic,
      messages: [{ key: event.payload.orderId, value: JSON.stringify(event) }],
    });
  }
}
