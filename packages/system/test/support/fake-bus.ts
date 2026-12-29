import { topicMatches } from '../../src/bus/message-bus.driver';
import type { BusMessage, BusClient } from '../../src/bus/clients/message-bus-client';

/** An in-memory broker: what is published reaches the subscriber of its topic. */
export function fakeBus() {
  const published: BusMessage[] = [];
  const subscriptions: string[][] = [];
  let deliver: ((message: BusMessage) => void) | null = null;
  let closed = false;

  const client: BusClient = {
    async subscribe(topics, onMessage) {
      subscriptions.push([...topics]);
      deliver = onMessage;
    },
    async publish(message) {
      published.push(message);
      if (deliver !== null && subscriptions.flat().some((topic) => topicMatches(topic, message.topic))) deliver(message);
    },
    backlog: async () => 'drained',
    async close() {
      closed = true;
    },
  };

  return { client, published, subscriptions, wasClosed: () => closed };
}
