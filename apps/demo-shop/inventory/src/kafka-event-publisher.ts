import type { Producer } from 'kafkajs';

import type { InventoryEvent, InventoryEventPublisher } from './reserve-stock.ts';

export class KafkaEventPublisher implements InventoryEventPublisher {
  private readonly producer: Producer;
  private readonly topic: string;

  constructor(producer: Producer, topic: string) {
    this.producer = producer;
    this.topic = topic;
  }

  // Keyed by order, or by product for a restock: the events of one order, or of one product, stay in order.
  async publish(event: InventoryEvent): Promise<void> {
    await this.producer.send({
      topic: this.topic,
      messages: [{ key: 'orderId' in event.payload ? event.payload.orderId : event.payload.sku, value: JSON.stringify(event) }],
    });
  }
}
