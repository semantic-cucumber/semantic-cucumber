import type { Producer } from 'kafkajs';

import type { CustomerEvent, CustomerEventPublisher } from './customer.ts';

export class KafkaEventPublisher implements CustomerEventPublisher {
  private readonly producer: Producer;
  private readonly topic: string;

  constructor(producer: Producer, topic: string) {
    this.producer = producer;
    this.topic = topic;
  }

  // Keyed by customer: every event of one account lands on the same partition, in order.
  async publish(event: CustomerEvent): Promise<void> {
    await this.producer.send({
      topic: this.topic,
      messages: [{ key: event.payload.customerId, value: JSON.stringify(event) }],
    });
  }
}
