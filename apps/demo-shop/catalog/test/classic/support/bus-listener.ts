import { Kafka, logLevel, type Consumer } from 'kafkajs';

/** Collects what a service publishes on one topic. */
export class BusListener<Message> {
  readonly received: Message[] = [];
  private readonly consumer: Consumer;
  private readonly topic: string;

  constructor(brokers: string[], topic: string) {
    this.topic = topic;
    // A group of its own per run: a group reused across runs would resume at old offsets.
    this.consumer = new Kafka({ clientId: 'classic-ti', brokers, logLevel: logLevel.ERROR }).consumer({
      groupId: `classic-ti-${topic}-${Date.now()}`,
    });
  }

  async start(): Promise<void> {
    // Until the group is joined, nothing is consumed: an event of the first scenario would be lost.
    const joined = new Promise<void>((resolve) => this.consumer.on(this.consumer.events.GROUP_JOIN, () => resolve()));
    await this.consumer.connect();
    await this.consumer.subscribe({ topic: this.topic, fromBeginning: false });
    await this.consumer.run({
      eachMessage: async ({ message }) => {
        if (message.value !== null) this.received.push(JSON.parse(message.value.toString()) as Message);
      },
    });
    await joined;
  }

  clear(): void {
    this.received.length = 0;
  }

  async stop(): Promise<void> {
    await this.consumer.disconnect();
  }
}
