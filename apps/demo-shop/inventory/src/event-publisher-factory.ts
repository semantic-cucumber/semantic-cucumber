import { connect } from 'amqplib';
import { Kafka } from 'kafkajs';

import { brokerEngineOf, EVENTS_EXCHANGE, kafkaBrokersOf } from '../../shared/src/broker.ts';
import { KafkaEventPublisher } from './kafka-event-publisher.ts';
import { RabbitMqEventPublisher } from './rabbitmq-event-publisher.ts';
import type { InventoryEventPublisher } from './reserve-stock.ts';

export async function connectEventPublisher(brokerUrl: string, topic: string): Promise<InventoryEventPublisher> {
  switch (brokerEngineOf(brokerUrl)) {
    case 'kafka': {
      const producer = new Kafka({ clientId: 'inventory', brokers: kafkaBrokersOf(brokerUrl) }).producer();
      await producer.connect();
      return new KafkaEventPublisher(producer, topic);
    }
    case 'rabbitmq': {
      const channel = await (await connect(brokerUrl)).createConfirmChannel();
      await channel.assertExchange(EVENTS_EXCHANGE, 'topic', { durable: true });
      return new RabbitMqEventPublisher(channel, EVENTS_EXCHANGE, topic);
    }
  }
}
