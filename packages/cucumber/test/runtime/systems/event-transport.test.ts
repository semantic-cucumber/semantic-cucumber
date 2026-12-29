import { afterEach, describe, expect, it } from 'vitest';
import { UseCases, type UseCase } from '../../../src/runtime/use-cases/use-case';
import type { MessageFactory } from '@semantic-cucumber/system';
import { Actor } from '../../../src/runtime/actors/actor';
import { Messages } from '../../../src/runtime/use-cases/event';
import {
  beforeMessagePublished,
  forgetEvents,
  incomingEventForReaction,
  useMessageTransport,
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
  useMessageTransport({ publish: async (message) => void published.push(message), messageFactories, ...(channel === undefined ? {} : { channel }) });
  return published;
}

const orderConfirmed = () =>
  Messages.create<OrderConfirmation>({ topic: 'inventory', name: 'OrderConfirmed', factory: 'customers', key: (payload) => payload.orderId });

describe('an incoming message delivers a declared message', () => {
  it('publishes it once on its topic, shaped by its factory, with its key', async () => {
    const published = recordingBus({ customers, carrier });

    await incomingEventForReaction().deliver(orderConfirmed(), { orderId: 'o-1', sku: 'A' });

    expect(published).toEqual([
      { topic: 'inventory', body: { type: 'OrderConfirmed', payload: { orderId: 'o-1', sku: 'A' } }, key: 'o-1', headers: {} },
    ]);
  });

  it('publishes without a key a message that declares none', async () => {
    const published = recordingBus();
    const orderCancelled = Messages.create<{ orderId: string }>({ topic: 'orders', name: 'OrderCancelled' });

    await incomingEventForReaction().deliver(orderCancelled, { orderId: 'o-1' });

    expect(published[0]?.key).toBeUndefined();
  });

  it('applies the only factory its channel declares when the message names none', async () => {
    const published = recordingBus({ carrier });
    const productRemoved = Messages.create<{ id: string }>({ topic: 'products', name: 'ProductRemoved' });

    await incomingEventForReaction().deliver(productRemoved, { id: 'p-1' });

    expect(published[0]?.body).toEqual({ eventType: 'ProductRemoved', data: { id: 'p-1' } });
  });

  // A producer in Avro or Protobuf is one more factory: what it returns leaves as it is.
  it('publishes the bytes a factory returns, intact', async () => {
    const bytes = new Uint8Array([0, 0, 0, 0, 7, 2, 4]);
    const published = recordingBus({ avro: () => bytes });
    const priceChanged = Messages.create<{ sku: string }>({ topic: 'prices', name: 'PriceChanged' });

    await incomingEventForReaction().deliver(priceChanged, { sku: 'A' });

    expect(published[0]?.body).toBe(bytes);
  });

  it('keeps the message under the message it is, and the content the step gave, for the report', async () => {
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

describe('an incoming message delivers a message by its address', () => {
  it('shapes it by the factory it names and publishes it with the key it gives', async () => {
    const published = recordingBus({ customers, carrier });

    await incomingEventForReaction().deliver({ name: 'OrderCancelled', topic: 'orders', factory: 'customers', key: 'o-1' }, { orderId: 'o-1' });

    expect(published).toEqual([
      { topic: 'orders', body: { type: 'OrderCancelled', payload: { orderId: 'o-1' } }, key: 'o-1', headers: {} },
    ]);
  });
});

describe('an incoming message is sent once the scenario says which use case it tests', () => {
  it('asks the scenario before publishing, with the message it is about to send', async () => {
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
      'The use case "Tell the customer their order is confirmed" is triggered by a message, not by an actor: deliver its message with incoming.deliver(<message>, payload) in a When.MessageReceived, and tag the scenario @use-case:<its name>.',
    );
  });
});

describe('the message factory of a message', () => {
  it('is required: a channel that declares none shapes nothing', async () => {
    recordingBus({});

    await expect(incomingEventForReaction().deliver(orderConfirmed(), { orderId: 'o-1', sku: 'A' })).rejects.toThrow(
      "No message factory declared: the message \"OrderConfirmed\" cannot be shaped. Declare messageFactories where its channel is declared, e.g. back().withBus({ url, messageFactories: { json: (messageName, payload) => ({ type: messageName, payload }) } }).",
    );
  });

  it('is refused when the message names one its channel does not declare, as the message loads', () => {
    recordingBus({ carrier });

    expect(orderConfirmed).toThrow('The message "OrderConfirmed" names the message factory "customers", which its channel does not declare: declared are carrier.');
  });

  it('is refused when the message loaded before the channel was declared', () => {
    orderConfirmed();

    expect(() => recordingBus({ carrier })).toThrow('The message "OrderConfirmed" names the message factory "customers", which its channel does not declare: declared are carrier.');
  });

  it('is asked of a message when its channel declares several', async () => {
    recordingBus({ customers, carrier });
    const productRemoved = Messages.create<{ id: string }>({ topic: 'products', name: 'ProductRemoved' });

    await expect(incomingEventForReaction().deliver(productRemoved, { id: 'p-1' })).rejects.toThrow(
      "The message \"ProductRemoved\" names no message factory, and its channel declares several (customers, carrier): write factory: '<name>' in its declaration.",
    );
  });
});

describe('an incoming message without a channel', () => {
  it('says what to connect', async () => {
    await expect(incomingEventForReaction().deliver(orderConfirmed(), { orderId: 'o-1', sku: 'A' })).rejects.toThrow(/No message transport connected/);
  });
});

describe('an incoming message and the scenario’s trace', () => {
  it('carries the traceparent of the current scenario in the headers, never in the message', async () => {
    const published = recordingBus();
    beginScenarioTrace(() => 'a'.repeat(32));

    await incomingEventForReaction().deliver(orderConfirmed(), { orderId: 'o-1', sku: 'A' });

    expect(published[0]?.headers.traceparent).toMatch(/^00-a{32}-[0-9a-f]{16}-01$/);
    expect(published[0]?.body).toEqual({ type: 'OrderConfirmed', payload: { orderId: 'o-1', sku: 'A' } });
  });
});

describe('beforeMessagePublished', () => {
  it('announces each message by its name and its channel, before publishing it', async () => {
    const order: string[] = [];
    useMessageTransport({ publish: async ({ topic }) => void order.push(`published ${topic}`), messageFactories: { customers }, channel: 'WebSocket' });
    beforeMessagePublished(async (eventName, channel) => void order.push(`announced ${eventName} on ${channel}`));

    await incomingEventForReaction().deliver(orderConfirmed(), { orderId: 'o-1', sku: 'A' });

    expect(order).toEqual(['announced OrderConfirmed on WebSocket', 'published inventory']);
  });

  it('publishes the message even when the listener fails', async () => {
    const published = recordingBus();
    beforeMessagePublished(async () => {
      throw new Error('capture impossible');
    });

    await incomingEventForReaction().deliver(orderConfirmed(), { orderId: 'o-1', sku: 'A' });

    expect(published).toHaveLength(1);
  });
});

describe('a message that names its bus', () => {
  const audited = () => Messages.create<{ sku: string }>({ bus: 'audit', topic: 'audits', name: 'AuditRequested' });

  function twoBuses(): { onDefault: OutgoingMessage[]; onAudit: OutgoingMessage[] } {
    const onDefault: OutgoingMessage[] = [];
    const onAudit: OutgoingMessage[] = [];
    useMessageTransport({
      publish: async (message) => void onDefault.push(message),
      messageFactories: { customers },
      namedBuses: { audit: { publish: async (message) => void onAudit.push(message), messageFactories: { carrier } } },
    });
    return { onDefault, onAudit };
  }

  it('is published on that bus alone, shaped by the factory declared there', async () => {
    const { onDefault, onAudit } = twoBuses();

    await incomingEventForReaction().deliver(audited(), { sku: 'A' });

    expect(onDefault).toEqual([]);
    expect(onAudit).toEqual([{ topic: 'audits', body: { eventType: 'AuditRequested', data: { sku: 'A' } }, headers: {} }]);
  });

  it('is refused as it is declared when the infra has no bus of that name', () => {
    twoBuses();

    expect(() => Messages.create({ bus: 'audti', topic: 'audits', name: 'AuditRequested' })).toThrow(
      'The message "AuditRequested" names the bus "audti", which the infra does not declare: declared are audit.',
    );
  });

  it('is refused when its factory belongs to another bus', () => {
    twoBuses();

    expect(() => Messages.create({ bus: 'audit', topic: 'audits', name: 'AuditRequested', factory: 'customers' })).toThrow(
      'names the message factory "customers", which its channel does not declare: declared are carrier.',
    );
  });

  it('goes out on a named bus when the infra has no default one', async () => {
    const published: OutgoingMessage[] = [];
    useMessageTransport({ messageFactories: {}, namedBuses: { audit: { publish: async (message) => void published.push(message), messageFactories: { carrier } } } });

    await incomingEventForReaction().deliver(audited(), { sku: 'A' });

    expect(published).toHaveLength(1);
    await expect(incomingEventForReaction().deliver({ topic: 'orders', name: 'OrderPlaced' }, {})).rejects.toThrow('has no default bus');
  });
});

describe('an address given without its name, from a file no type checks', () => {
  it('is refused rather than published', async () => {
    const published = recordingBus();

    await expect(incomingEventForReaction().deliver({ topic: 'orders' } as never, {})).rejects.toThrow('says no name');
    await expect(incomingEventForReaction().deliver({ topic: 'orders', name: '' }, {})).rejects.toThrow('says no name');
    expect(published).toEqual([]);
  });
});
