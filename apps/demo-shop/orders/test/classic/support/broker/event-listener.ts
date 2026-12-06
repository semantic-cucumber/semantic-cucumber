import { randomUUID } from 'node:crypto';

import { Kafka, logLevel, type Consumer } from 'kafkajs';

import { waitFor } from '../wait.ts';

export interface ReceivedEvent {
  readonly type: string;
  readonly payload: Readonly<Record<string, unknown>>;
}

/** Listens to what orders announces on its topic, for the whole run; each scenario starts from an empty record. */
export class EventListener {
  private readonly consumer: Consumer;
  private readonly topic: string;
  private events: ReceivedEvent[] = [];

  constructor(brokers: string[], topic: string) {
    // Silent: kafkajs logs the coordinator retries of a fresh broker as errors; a real failure surfaces as a timeout.
    const kafka = new Kafka({ clientId: 'orders-tests', brokers, logLevel: logLevel.NOTHING });
    // A group of its own per run: no committed offset from an earlier run can make it skip an event.
    // A short poll: disconnecting waits for the pending fetch, 5 s by default on a quiet topic.
    this.consumer = kafka.consumer({ groupId: `orders-tests-${randomUUID()}`, maxWaitTimeInMs: 100 });
    this.topic = topic;
  }

  async start(): Promise<void> {
    let joined = false;
    this.consumer.on(this.consumer.events.GROUP_JOIN, () => {
      joined = true;
    });
    await this.consumer.connect();
    await this.consumer.subscribe({ topic: this.topic, fromBeginning: true });
    await this.consumer.run({
      eachMessage: async ({ message }) => {
        if (message.value !== null) this.events.push(JSON.parse(message.value.toString('utf8')) as ReceivedEvent);
      },
    });
    // Until the partition is assigned, an event published by the first scenario could go unseen.
    await waitFor('the Kafka consumer to join its group', () => (joined ? true : undefined), { timeoutMs: 30_000 });
  }

  receivedEvents(): readonly ReceivedEvent[] {
    return [...this.events];
  }

  forget(): void {
    this.events = [];
  }

  stop(): Promise<void> {
    return this.consumer.disconnect();
  }
}
