import { Kafka, logLevel, type Producer } from 'kafkajs';

/** Publishes on a topic, as the other services do. */
export class BusPublisher {
  private readonly producer: Producer;

  constructor(brokers: string[]) {
    this.producer = new Kafka({ clientId: 'classic-ti-publisher', brokers, logLevel: logLevel.ERROR }).producer();
  }

  async start(): Promise<void> {
    await this.producer.connect();
  }

  async publish(topic: string, key: string, message: unknown): Promise<void> {
    await this.producer.send({ topic, messages: [{ key, value: JSON.stringify(message) }] });
  }

  async stop(): Promise<void> {
    await this.producer.disconnect();
  }
}
