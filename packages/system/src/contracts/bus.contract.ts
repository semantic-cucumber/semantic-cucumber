import type { BusConfig } from '../bus/bus-config';
import type { BusEngine } from '../drivers/engines';
import type { BusTap, ObservedMessage } from '../bus/clients/message-bus-client';
import { MessageBusDriver } from '../bus/message-bus.driver';
import { eventually, expectSame, expectThat, type ContractCase } from './contract';

export interface BusContractOptions {
  readonly engine: BusEngine;
  /** The bus, as the infra would declare it. */
  readonly config: BusConfig;
  /**
   * Two topics the cases publish to, existing beforehand where the engine needs it (Kafka).
   * Defaults to `contract.first` and `contract.second`, prefix of the config applied.
   */
  readonly topics?: readonly [string, string];
  /** How long a published message may take to be collected. Defaults to 10 s. */
  readonly timeoutMs?: number;
  /** How long a scenario waits for its buses at its end. Defaults to the runner's, `SCENARIO_BUS_BOUND_MS`. */
  readonly settleBoundMs?: number;
  /**
   * Whether the bus creates a topic on its first publication, as Kafka does by default. False on a broker that refuses it
   * (`auto.create.topics.enable=false`): the case of a topic created after the subscription is then left out.
   */
  readonly createsTopicsOnPublish?: boolean;
}

/** What the runner of `semantic-cucumber` waits at the end of a scenario for its buses, before reading them. */
export const SCENARIO_BUS_BOUND_MS = 500;

/**
 * What a bus engine must do for a `Systems.MessageBus` view to read the same on it as on Kafka or
 * RabbitMQ: one subscription delivers the messages of each watched topic, and of that topic only;
 * a publication resolves once the bus holds it; and observing takes nothing away from another
 * consumer of the same topic — the service under test.
 *
 * The cases recognise their own messages by a marker, so messages left on the bus by an earlier
 * run (a Kafka topic keeps them) do not count. A message already on a topic when the subscription
 * opens is not collected: it would be credited to the first scenario.
 *
 * A message is bytes, carried untouched: a Confluent Avro value starts with a zero byte and a
 * schema id, which no longer read back once turned into text.
 */
export function busEngineContract(options: BusContractOptions): readonly ContractCase[] {
  const [first, second] = options.topics ?? ['contract.first', 'contract.second'];
  const timeoutMs = options.timeoutMs ?? 10_000;
  const marker = `contract-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  // A name of its own per run: the topic must not exist when the subscription opens.
  const created = `${first}.created-${marker}`;
  const observer = new MessageBusDriver(options.engine.client(options.config), { topicPrefix: options.config.topicPrefix });
  // Another consumer of the same topic, standing for the service: its own group, its own client.
  const service = new MessageBusDriver(options.engine.client(secondConsumer(options.config)), { topicPrefix: options.config.topicPrefix });
  const markedOn = (driver: MessageBusDriver, topic: string): unknown[] =>
    driver
      .collected(topic)
      .map((message) => jsonOrNothing(message.value))
      .filter((payload) => payload?.marker === marker)
      .map((payload) => payload?.n);

  const tapClient = options.engine.client(secondConsumer(options.config));
  const tap = tapClient.tap?.();

  const cases: ContractCase[] = [
    subscribingCase(observer, service, [first, second, created], marker),
    nothingHeldBeforeCase(observer, first, marker, timeoutMs),
    ...(options.createsTopicsOnPublish === false ? [] : [createdAfterSubscribingCase(observer, created, marker, options.settleBoundMs ?? SCENARIO_BUS_BOUND_MS)]),
    {
      name: 'delivers what is published on a topic, to the watchers of that topic only',
      async run() {
        await observer.publish(first, { marker, n: 1 });
        await eventually(() => expectSame(markedOn(observer, first), [1], `the messages collected on ${first}`), timeoutMs);
        expectSame(markedOn(observer, second), [], `the messages collected on ${second}`);
      },
    },
    {
      name: 'takes nothing away from another consumer of the topic: observing never steals',
      async run() {
        await observer.publish(first, { marker, n: 2 });
        await eventually(() => expectSame(markedOn(observer, first), [1, 2], 'the messages the observer collected'), timeoutMs);
        await eventually(() => expectSame(markedOn(service, first), [1, 2], 'the messages the other consumer received'), timeoutMs);
      },
    },
    {
      name: 'carries a message byte for byte, with its key where the engine has keys, and its headers',
      async run() {
        await observer.publish(first, BINARY_VALUE, BINARY_KEY, { 'contract-marker': marker });
        await eventually(() => {
          const received = observer.collected(first).find((message) => message.headers?.['contract-marker'] === marker);
          expectThat(received !== undefined, `No message carrying its headers was collected on ${first}: the headers were lost, or the message.`);
          expectSame([...(received?.value ?? [])], [...BINARY_VALUE], 'the bytes of the value');
          // A bus without keys (RabbitMQ) delivers none; a bus with keys delivers it intact.
          if (received?.key !== null) expectSame([...(received?.key ?? [])], [...BINARY_KEY], 'the bytes of the key');
        }, timeoutMs);
      },
    },
    {
      name: 'tells, once its watchers have what was published, that nothing is on its way to them',
      async run() {
        await eventually(() => expectSame(markedOn(observer, first), [1, 2], 'the messages the observer collected'), timeoutMs);
        await expectSettled(observer, timeoutMs);
      },
    },
    ...(tap === undefined ? [] : [tapCase(tap, observer, second, marker, timeoutMs)]),
    {
      name: 'closes its subscriptions and its publisher',
      async run() {
        await observer.close();
        await service.close();
        await tap?.close();
        await tapClient.close();
      },
    },
  ];
  return cases;
}

/** A message is left on the first topic beforehand: a Kafka topic keeps it, and a subscription must not collect it. */
function subscribingCase(observer: MessageBusDriver, service: MessageBusDriver, topics: readonly [string, string, string], marker: string): ContractCase {
  const [first] = topics;
  return {
    name: 'subscribes once to every watched topic',
    async run() {
      await observer.publish(first, { marker, n: 0 }, ORDERED_KEY);
      observer.forgetPublished();
      observer.watch(topics);
      service.watch([first]);
      await observer.open();
      await service.open();
    },
  };
}

/** A witness published after the subscription, on the same key: once it is collected, an earlier message replayed would be too. */
function nothingHeldBeforeCase(observer: MessageBusDriver, topic: string, marker: string, timeoutMs: number): ContractCase {
  const witness = `${marker}-witness`;
  return {
    name: 'collects nothing a topic held before it subscribed',
    async run() {
      await observer.publish(topic, { marker: witness }, ORDERED_KEY);
      await eventually(() => {
        const collected = observer.collected(topic).map((message) => jsonOrNothing(message.value)?.marker);
        expectThat(collected.includes(witness), `The message published after the subscription was not collected on ${topic}.`);
      }, timeoutMs);
      const before = observer.collected(topic).filter((message) => jsonOrNothing(message.value)?.marker === marker);
      expectSame(before.length, 0, `the messages collected on ${topic} that were there before the subscription`);
    },
  };
}

/**
 * A broker that creates a topic on its first publication (Kafka's default): the scenario that published waits for the
 * subscription to read the new topic, and finds the message in its own window.
 */
function createdAfterSubscribingCase(observer: MessageBusDriver, topic: string, marker: string, settleBoundMs: number): ContractCase {
  return {
    name: 'delivers, within its scenario, a message on a topic created after the subscription',
    async run() {
      await observer.publish(topic, { marker, n: 7 });
      expectSame(await observer.settle(settleBoundMs), 'settled', `how the bus settles once a message created ${topic}`);
      const collected = observer.collected(topic).map((message) => jsonOrNothing(message.value)).filter((payload) => payload?.marker === marker);
      expectSame(collected.map((payload) => payload?.n), [7], `the messages collected on ${topic}, created after the subscription`);
    },
  };
}

// The same key lands on the same partition, where a bus keeps the order.
const ORDERED_KEY = 'contract-order';

/** For an engine that can follow every topic (Kafka, RabbitMQ): what `run --observe` relies on. */
function tapCase(tap: BusTap, publisher: MessageBusDriver, topic: string, marker: string, timeoutMs: number): ContractCase {
  const ours = (messages: readonly ObservedMessage[]): ObservedMessage[] =>
    messages.filter((message) => jsonOrNothing(message.value)?.marker === marker && jsonOrNothing(message.value)?.n === 9);
  return {
    name: 'reads every topic from a consumer of its own, each message once with its partition, from the moment it opened',
    async run() {
      await tap.open();
      await tap.drain();
      await publisher.publish(topic, { marker, n: 9 });
      const seen: ObservedMessage[] = [];
      await eventually(async () => {
        seen.push(...(await tap.drain()).messages);
        expectThat(ours(seen).length > 0, 'The tap did not read a message published after it opened.');
      }, timeoutMs);
      expectSame(ours(seen).length, 1, 'the messages the tap read once');
      expectThat(Number.isInteger(ours(seen)[0]?.partition), 'The tap did not say the partition of the message.');
      const again = await tap.drain();
      expectSame(ours(again.messages), [], 'what a second drain gives again');
      expectThat(again.caughtUp, 'The tap did not say it caught up with the broker, with nothing left to read.');
    },
  };
}

// A zero byte, a schema id, then bytes that are no UTF-8: what a text conversion corrupts.
const BINARY_VALUE = new Uint8Array([0x00, 0x00, 0x00, 0x00, 0x2a, 0xff, 0xfe, 0xc3, 0x28, 0x80]);
const BINARY_KEY = new Uint8Array([0x00, 0x01, 0xff]);

/** Another run may have left anything on a topic: what is not a JSON object of the cases is skipped. */
function jsonOrNothing(value: Uint8Array): { marker?: string; n?: number } | undefined {
  try {
    return JSON.parse(new TextDecoder().decode(value)) as { marker?: string; n?: number };
  } catch {
    return undefined;
  }
}

/** The same bus seen by another consumer: a group of its own, so that the two do not share the messages. */
function secondConsumer(config: BusConfig): BusConfig {
  return {
    ...config,
    groupId: config.groupId === undefined ? undefined : `${config.groupId}-second`,
    clientId: `${config.clientId ?? 'semantic-cucumber'}-second`,
  };
}

/** An engine that cannot tell settles too: the library then waits its grace delay. */
async function expectSettled(driver: MessageBusDriver, timeoutMs: number): Promise<void> {
  expectSame(await driver.settle(timeoutMs), 'settled', 'how the bus settles once its messages arrived');
}
