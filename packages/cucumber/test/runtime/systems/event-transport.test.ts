import { afterEach, describe, expect, it } from 'vitest';
import { UseCases, type UseCase } from '../../../src/runtime/use-cases/use-case';
import { Actor } from '../../../src/runtime/actors/actor';
import { Events } from '../../../src/runtime/use-cases/event';
import {
  beforeEventPublished,
  forgetEvents,
  incomingEventForReaction,
  useEvents,
  type MessageFactory,
  type OutgoingMessage,
} from '../../../src/runtime/systems/event-transport';
import { beginScenarioTrace, endScenarioTrace } from '../../../src/model/scenario-trace';

afterEach(() => {
  forgetEvents();
  endScenarioTrace();
});

interface OrderConfirmation {
  readonly orderId: string;
  readonly sku: string;
}

const customers: MessageFactory = (eventName, payload) => ({ type: eventName, payload });
const carrier: MessageFactory = (eventName, payload) => ({ eventType: eventName, data: payload });

function recordingBus(messageFactories: Readonly<Record<string, MessageFactory>> = { customers }, channel?: string): OutgoingMessage[] {
  const published: OutgoingMessage[] = [];
  useEvents({ publish: async (message) => void published.push(message), messageFactories, ...(channel === undefined ? {} : { channel }) });
  return published;
}

const orderConfirmed = () =>
  Events.message<OrderConfirmation>({ topic: 'inventory', event: 'OrderConfirmed', factory: 'customers', key: (payload) => payload.orderId });

describe('an incoming event delivers a declared event', () => {
  it('publishes it once on its topic, shaped by its factory, with its key', async () => {
    const published = recordingBus({ customers, carrier });

    await incomingEventForReaction().deliver(orderConfirmed(), { orderId: 'o-1', sku: 'A' });

    expect(published).toEqual([
      { topic: 'inventory', message: { type: 'OrderConfirmed', payload: { orderId: 'o-1', sku: 'A' } }, key: 'o-1', headers: {} },
    ]);
  });

  it('publishes without a key an event that declares none', async () => {
    const published = recordingBus();
    const orderCancelled = Events.message<{ orderId: string }>({ topic: 'orders', event: 'OrderCancelled' });

    await incomingEventForReaction().deliver(orderCancelled, { orderId: 'o-1' });

    expect(published[0]?.key).toBeUndefined();
  });

  it('applies the only factory its channel declares when the event names none', async () => {
    const published = recordingBus({ carrier });
    const productRemoved = Events.message<{ id: string }>({ topic: 'products', event: 'ProductRemoved' });

    await incomingEventForReaction().deliver(productRemoved, { id: 'p-1' });

    expect(published[0]?.message).toEqual({ eventType: 'ProductRemoved', data: { id: 'p-1' } });
  });

  // A producer in Avro or Protobuf is one more factory: what it returns leaves as it is.
  it('publishes the bytes a factory returns, intact', async () => {
    const bytes = new Uint8Array([0, 0, 0, 0, 7, 2, 4]);
    const published = recordingBus({ avro: () => bytes });
    const priceChanged = Events.message<{ sku: string }>({ topic: 'prices', event: 'PriceChanged' });

    await incomingEventForReaction().deliver(priceChanged, { sku: 'A' });

    expect(published[0]?.message).toBe(bytes);
  });

  it('keeps the message under the event it is, and the content the step gave, for the report', async () => {
    recordingBus();
    const incoming = incomingEventForReaction();
    expect(incoming.used).toBe(false);

    await incoming.deliver(orderConfirmed(), { orderId: 'o-1', sku: 'A' });

    expect(incoming.used).toBe(true);
    expect(incoming.received).toEqual([
      { id: 'OrderConfirmed', message: { type: 'OrderConfirmed', payload: { orderId: 'o-1', sku: 'A' } }, payload: { orderId: 'o-1', sku: 'A' } },
    ]);
  });
});

describe('an incoming event delivers an event by its address', () => {
  it('shapes it by the factory it names and publishes it with the key it gives', async () => {
    const published = recordingBus({ customers, carrier });

    await incomingEventForReaction().deliver({ event: 'OrderCancelled', topic: 'orders', factory: 'customers', key: 'o-1' }, { orderId: 'o-1' });

    expect(published).toEqual([
      { topic: 'orders', message: { type: 'OrderCancelled', payload: { orderId: 'o-1' } }, key: 'o-1', headers: {} },
    ]);
  });
});

describe('an incoming event is sent once the scenario says which use case it tests', () => {
  it('asks the scenario before publishing, with the event it is about to send', async () => {
    const published = recordingBus();
    const asked: string[] = [];

    await incomingEventForReaction((event) => void asked.push(event)).deliver(orderConfirmed(), { orderId: 'o-1', sku: 'A' });

    expect(asked).toEqual(['OrderConfirmed']);
    expect(published).toHaveLength(1);
  });

  it('publishes nothing when the scenario refuses', async () => {
    const published = recordingBus();
    const refusing = () => {
      throw new Error('no use case');
    };

    await expect(incomingEventForReaction(refusing).deliver(orderConfirmed(), { orderId: 'o-1', sku: 'A' })).rejects.toThrow('no use case');
    expect(published).toEqual([]);
  });

  it('leaves to the actor no use case that only a message triggers', async () => {
    const notifyOrderConfirmed = UseCases.create({ description: 'Tell the customer their order is confirmed', message: orderConfirmed() });

    await expect(new Actor('Alice', 'customer').performs(notifyOrderConfirmed as unknown as UseCase<void>)).rejects.toThrow(
      'The use case "Tell the customer their order is confirmed" is triggered by a message, not by an actor: deliver its event with incoming.deliver(<event>, payload) in a When.EventReceived, and tag the scenario @use-case:<its name>.',
    );
  });
});

describe('the message factory of an event', () => {
  it('is required: a channel that declares none shapes nothing', async () => {
    recordingBus({});

    await expect(incomingEventForReaction().deliver(orderConfirmed(), { orderId: 'o-1', sku: 'A' })).rejects.toThrow(
      "No message factory declared: the event \"OrderConfirmed\" cannot be shaped. Declare messageFactories where its channel is declared, e.g. back().withBus({ url, messageFactories: { json: (eventName, payload) => ({ type: eventName, payload }) } }).",
    );
  });

  it('is refused when the event names one its channel does not declare, as the event loads', () => {
    recordingBus({ carrier });

    expect(orderConfirmed).toThrow('The event "OrderConfirmed" names the message factory "customers", which its channel does not declare: declared are carrier.');
  });

  it('is refused when the event loaded before the channel was declared', () => {
    orderConfirmed();

    expect(() => recordingBus({ carrier })).toThrow('The event "OrderConfirmed" names the message factory "customers", which its channel does not declare: declared are carrier.');
  });

  it('is asked of an event when its channel declares several', async () => {
    recordingBus({ customers, carrier });
    const productRemoved = Events.message<{ id: string }>({ topic: 'products', event: 'ProductRemoved' });

    await expect(incomingEventForReaction().deliver(productRemoved, { id: 'p-1' })).rejects.toThrow(
      "The event \"ProductRemoved\" names no message factory, and its channel declares several (customers, carrier): write factory: '<name>' in its declaration.",
    );
  });
});

describe('an incoming event without a channel', () => {
  it('says what to connect', async () => {
    await expect(incomingEventForReaction().deliver(orderConfirmed(), { orderId: 'o-1', sku: 'A' })).rejects.toThrow(/No event transport connected/);
  });
});

describe('an incoming event and the scenario’s trace', () => {
  it('carries the traceparent of the current scenario in the headers, never in the message', async () => {
    const published = recordingBus();
    beginScenarioTrace(() => 'a'.repeat(32));

    await incomingEventForReaction().deliver(orderConfirmed(), { orderId: 'o-1', sku: 'A' });

    expect(published[0]?.headers.traceparent).toMatch(/^00-a{32}-[0-9a-f]{16}-01$/);
    expect(published[0]?.message).toEqual({ type: 'OrderConfirmed', payload: { orderId: 'o-1', sku: 'A' } });
  });
});

describe('beforeEventPublished', () => {
  it('announces each event by its name and its channel, before publishing it', async () => {
    const order: string[] = [];
    useEvents({ publish: async ({ topic }) => void order.push(`published ${topic}`), messageFactories: { customers }, channel: 'WebSocket' });
    beforeEventPublished(async (eventName, channel) => void order.push(`announced ${eventName} on ${channel}`));

    await incomingEventForReaction().deliver(orderConfirmed(), { orderId: 'o-1', sku: 'A' });

    expect(order).toEqual(['announced OrderConfirmed on WebSocket', 'published inventory']);
  });

  it('publishes the event even when the listener fails', async () => {
    const published = recordingBus();
    beforeEventPublished(async () => {
      throw new Error('capture impossible');
    });

    await incomingEventForReaction().deliver(orderConfirmed(), { orderId: 'o-1', sku: 'A' });

    expect(published).toHaveLength(1);
  });
});
