import { describe, expect, it } from 'vitest';
import { confluentKafkaClient } from '../../../src/bus/clients/kafka.client';
import { BUS_ASSIGNMENT_BOUND_MS } from '../../../src/bus/clients/message-bus-client';
import { MessageBusDriver } from '../../../src/bus/message-bus.driver';
import { SCENARIO_BUS_BOUND_MS } from '../../../src/contracts/bus.contract';
import { eventually } from '../../../src/contracts/contract';

/** Against a real broker that creates a topic on its first publication: the bench of apps/demo-shop serves one. */
const url = process.env['CONTRACT_KAFKA_URL'];
const brokers = url?.replace(/^kafka:\/\//, '') ?? '';
const run = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const driverOn = (groupId?: string) => new MessageBusDriver(confluentKafkaClient({ brokers, groupId, clientId: `kafka-it-${run}` }));
const numbersOn = (driver: MessageBusDriver, topic: string) =>
  driver.collected(topic).map((message) => (JSON.parse(new TextDecoder().decode(message.value)) as { n: number }).n);

async function timed(settling: Promise<unknown>): Promise<number> {
  const startedAt = Date.now();
  await settling;
  return Date.now() - startedAt;
}

describe.skipIf(url === undefined)('the Kafka client against a real broker', () => {
  it('reads the other topics exactly once while the group takes in a topic created during the run', async () => {
    const [steady, created] = [`kafka-it.steady-${run}`, `kafka-it.created-${run}`];
    const observer = driverOn();
    await observer.publish(steady, { n: -1 });
    observer.watch([steady, created]);
    await observer.open();
    try {
      for (let n = 0; n < 30; n += 1) {
        await observer.publish(steady, { n });
        if (n === 10) await observer.publish(created, { n: 100 });
        await new Promise((resolve) => setTimeout(resolve, 50));
      }

      await eventually(() => expect(numbersOn(observer, created)).toEqual([100]), 10_000);
      await eventually(() => expect(numbersOn(observer, steady)).toEqual([...Array(30).keys()]), 10_000);
    } finally {
      await observer.close();
    }
  }, 60_000);

  // Two runs sharing a fixed group: the member left without the partition would wait for it at every scenario.
  it('waits once in the run for a partition another member of a shared group holds', async () => {
    const topic = `kafka-it.shared-${run}`;
    const members = [driverOn(`kafka-it-shared-${run}`), driverOn(`kafka-it-shared-${run}`)];
    await members[0]!.publish(topic, { n: 0 });
    for (const member of members) member.watch([topic]);
    await Promise.all(members.map((member) => member.open()));
    try {
      const first = await Promise.all(members.map((member) => timed(member.settle(SCENARIO_BUS_BOUND_MS))));
      const second = await Promise.all(members.map((member) => timed(member.settle(SCENARIO_BUS_BOUND_MS))));

      expect(Math.max(...first)).toBeLessThan(SCENARIO_BUS_BOUND_MS + BUS_ASSIGNMENT_BOUND_MS + 1_000);
      expect(Math.max(...second)).toBeLessThan(SCENARIO_BUS_BOUND_MS);
    } finally {
      await Promise.all(members.map((member) => member.close()));
    }
  }, 120_000);
});
