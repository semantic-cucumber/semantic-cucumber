import { MessageBusSystem, topic } from '../../src/bus/message-bus';
import type { JournalObservable } from '../../src/core/journal';
import type { TopicMessage } from '../../src/bus/message-bus';

/** Compiled, never run: a `@ts-expect-error` that stops being true becomes an error itself. */
type StockEvent = { type: 'OrderConfirmed'; payload: { orderId: string } };

class StockEvents extends MessageBusSystem.with({
  name: 'bus:inventory',
  topics: {
    inventory: topic('inventory', (message) => message.json<StockEvent>()),
    typed: topic<StockEvent>('inventory.typed'),
    untyped: topic('audit'),
    bytes: topic('binary', (message: TopicMessage) => message.value),
  },
}) {}

declare const events: StockEvents;

// The decoded type reaches the journal; without decode, the JSON body, typed by the topic or unknown.
const decoded: JournalObservable<StockEvent> = events.topics.inventory;
const typed: JournalObservable<StockEvent> = events.topics.typed;
const untyped: JournalObservable<unknown> = events.topics.untyped;
const bytes: JournalObservable<Uint8Array> = events.topics.bytes;
void decoded;
void typed;
void untyped;
void bytes;

// @ts-expect-error — an untyped topic says nothing of its body.
const guessed: JournalObservable<StockEvent> = events.topics.untyped;
void guessed;

// @ts-expect-error — an undeclared topic does not exist.
events.topics.missing;

// @ts-expect-error — no name.
MessageBusSystem.with({ topics: {} });
// @ts-expect-error — no topics.
MessageBusSystem.with({ name: 'bus:x' });
