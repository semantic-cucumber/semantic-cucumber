import type { Producer } from 'kafkajs';

import type { CatalogEvent, CatalogEventPublisher } from './product.ts';

export class KafkaEventPublisher implements CatalogEventPublisher {
  private readonly producer: Producer;
  private readonly topic: string;

  constructor(producer: Producer, topic: string) {
    this.producer = producer;
    this.topic = topic;
  }

  // Keyed by SKU: every event of one product lands on the same partition, in order.
  async publish(event: CatalogEvent): Promise<void> {
    await this.producer.send({
      topic: this.topic,
      messages: [{ key: event.payload.sku, value: JSON.stringify(event) }],
    });
  }
}
