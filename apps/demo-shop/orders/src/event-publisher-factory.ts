import { connect } from 'amqplib';
import { Kafka } from 'kafkajs';

import { brokerEngineOf, EVENTS_EXCHANGE, kafkaBrokersOf } from '../../shared/src/broker.ts';
import type { OrderEventPublisher } from './order-events.ts';
import { KafkaEventPublisher } from './kafka-event-publisher.ts';
import { RabbitMqEventPublisher } from './rabbitmq-event-publisher.ts';

export async function connectEventPublisher(brokerUrl: string, topic: string): Promise<OrderEventPublisher> {
  switch (brokerEngineOf(brokerUrl)) {
    case 'kafka': {
      const producer = new Kafka({ clientId: 'orders', brokers: kafkaBrokersOf(brokerUrl) }).producer();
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
