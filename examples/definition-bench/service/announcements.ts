import { Kafka, type Producer } from 'kafkajs';

export type Announcement = { readonly id: string };

/** What the service publishes on its topic, as JSON. */
export class Announcements {
  private readonly producer: Producer;
  private readonly topic: string;

  constructor(brokerUrl: string, topic: string) {
    this.producer = new Kafka({ clientId: 'definition-bench', brokers: [new URL(brokerUrl).host] }).producer();
    this.topic = topic;
  }

  connect(): Promise<void> {
    return this.producer.connect();
  }

  async publish(announcement: Announcement): Promise<void> {
    await this.producer.send({ topic: this.topic, messages: [{ key: announcement.id, value: JSON.stringify(announcement) }] });
  }
}
