import type { Consumer } from 'kafkajs';

import type { EventFeed } from './event-feed.ts';

export class KafkaEventFeed implements EventFeed {
  private readonly consumer: Consumer;
  private readonly topics: readonly string[];

  constructor(consumer: Consumer, topics: readonly string[]) {
    this.consumer = consumer;
    this.topics = topics;
  }

  // One consumer for every topic: two consumers of the same group subscribed to different topics would keep
  // taking each other's partitions away. Resolves on the group join, not on `run`: a message produced before the
  // partitions are assigned would be read, but a health check answering earlier would race it.
  async start(handle: (message: string) => Promise<void>): Promise<void> {
    const joined = new Promise<void>((resolve) => {
      this.consumer.on(this.consumer.events.GROUP_JOIN, () => resolve());
    });
    await this.consumer.connect();
    await this.consumer.subscribe({ topics: [...this.topics], fromBeginning: true });
    await this.consumer.run({
      eachMessage: async ({ message }) => {
        if (message.value !== null) await handle(message.value.toString());
      },
    });
    await joined;
  }
}
