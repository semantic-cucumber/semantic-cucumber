import { connect } from 'amqplib';
import { Kafka } from 'kafkajs';

import { brokerEngineOf, EVENTS_EXCHANGE, kafkaBrokersOf } from '../../shared/src/broker.ts';
import type { EventFeed } from './event-feed.ts';
import { KafkaEventFeed } from './kafka-event-feed.ts';
import { RabbitMqEventFeed } from './rabbitmq-event-feed.ts';

const CONSUMER_NAME = 'notifications';

export async function connectEventFeed(brokerUrl: string, topics: readonly string[]): Promise<EventFeed> {
  switch (brokerEngineOf(brokerUrl)) {
    case 'kafka': {
      const kafka = new Kafka({ clientId: CONSUMER_NAME, brokers: kafkaBrokersOf(brokerUrl) });
      return new KafkaEventFeed(kafka.consumer({ groupId: CONSUMER_NAME }), topics);
    }
    case 'rabbitmq': {
      const channel = await (await connect(brokerUrl)).createChannel();
      return new RabbitMqEventFeed(channel, EVENTS_EXCHANGE, topics, CONSUMER_NAME);
    }
  }
}
