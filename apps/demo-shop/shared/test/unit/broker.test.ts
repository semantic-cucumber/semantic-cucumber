import { describe, expect, it } from 'vitest';

import { brokerEngineOf, kafkaBrokersOf } from '../../src/broker.ts';

describe('choosing the broker from its URL', () => {
  it('reads Kafka from a kafka:// URL', () => {
    expect(brokerEngineOf('kafka://kafka:9092')).toBe('kafka');
  });

  it('reads RabbitMQ from an amqp:// URL', () => {
    expect(brokerEngineOf('amqp://guest:guest@rabbitmq:5672')).toBe('rabbitmq');
  });

  it('refuses a broker the services have no adapter for', () => {
    expect(() => brokerEngineOf('nats://nats:4222')).toThrow('kafka://, amqp://');
  });

  it('gives kafkajs the brokers of a kafka:// URL', () => {
    expect(kafkaBrokersOf('kafka://a:9092,b:9092')).toEqual(['a:9092', 'b:9092']);
  });
});
