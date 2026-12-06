import { describe, expect, it } from 'vitest';
import type { ViewText } from '../../../../../../../../src/support/view-text';
import type { SystemDown } from '../../../../../../../../src/model/dependencies/dependency-outage';
import { eventSheetScreenOf, eventsScreenOf, type EventReading, type EventSheetScenario, type UseCaseOfEventReading } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/events/event-view';


const event = (id: string, more: Partial<EventReading> = {}): EventReading => ({ id, topic: `${id}-topic`, domain: 'order', scenarios: 0, useCases: [], covered: false, ...more });
const events: EventReading[] = [
  event('OrderPlaced', { producer: 'orders', scenarios: 3, covered: true, useCases: ['Reserve the stock', 'Send a receipt'] }),
  event('OrderCancelled', { producer: 'orders', useCases: ['Release the stock'] }),
  event('ParcelShipped', { producer: 'shipping', scenarios: 1, covered: true }),
  event('PriceChanged', { domain: 'catalog' }),
];
const eventCase = (kind: string, expected: boolean, covered: boolean) => ({ kind, expected, covered, scenarios: covered ? 1 : 0 });
const useCases: UseCaseOfEventReading[] = [
  { name: 'Reserve the stock', eventCases: [eventCase('nominal', true, true), eventCase('inputDown', true, true), eventCase('ignored', false, false)] },
  { name: 'Send a receipt', eventCases: [eventCase('nominal', true, true), eventCase('eventRejected', true, false)] },
  { name: 'Release the stock', eventCases: [] },
];
const down = (system: string): SystemDown => ({ system }) as unknown as SystemDown;
const scenarios: EventSheetScenario[] = [
  { key: 'stock.feature|Reserve', feature: 'features/stock.feature', scenario: 'Reserve', label: 'reserve the stock of an order', events: ['OrderPlaced'], case: 'nominal', failures: [] },
  { feature: 'features/stock.feature', scenario: 'Reserve when the warehouse is down', events: ['OrderPlaced'], case: 'inputDown', failures: [down('warehouse-api'), down('ledger-api')] },
  { key: 'mail.feature|Receipt', feature: 'features/mail.feature', scenario: 'Receipt', events: ['OrderPlaced'], case: 'event:eventRejected', failures: [] },
  { key: 'ship.feature|Ship', feature: 'features/ship.feature', scenario: 'Ship', events: ['ParcelShipped'], case: null, failures: [] },
];
const caseSaid = (kind: string): ViewText => `case(${kind})`;

describe('the list of events', () => {
  it('groups the events by producer, each card with its topic, its figure, its badges and its use cases', () => {
    expect(eventsScreenOf(events, useCases, '')).toEqual({
  count: { key: 'events.found', params: { count: 4 } },
  empty: null,
  groups: [
    {
      producer: 'orders',
      count: { key: 'events.count', params: { count: 2 } },
      cards: [
        {
          id: 'OrderCancelled',
          topic: { key: 'events.topic', params: { topic: 'OrderCancelled-topic' } },
          figure: null,
          badges: [{ key: 'events.neverReceived' }],
          useCases: [{ name: 'Release the stock', count: '0 / 0', complete: false }],
        },
        {
          id: 'OrderPlaced',
          topic: { key: 'events.topic', params: { topic: 'OrderPlaced-topic' } },
          figure: { value: 3, label: { key: 'systems.stat.scenarios', params: { count: 3 } } },
          badges: [],
          useCases: [
            { name: 'Reserve the stock', count: '2 / 2', complete: true },
            { name: 'Send a receipt', count: '1 / 2', complete: false },
          ],
        },
      ],
    },
    {
      producer: 'shipping',
      count: { key: 'events.count', params: { count: 1 } },
      cards: [
        {
          id: 'ParcelShipped',
          topic: { key: 'events.topic', params: { topic: 'ParcelShipped-topic' } },
          figure: { value: 1, label: { key: 'systems.stat.scenarios', params: { count: 1 } } },
          badges: [{ key: 'events.noUseCase' }],
          useCases: [],
        },
      ],
    },
    {
      producer: { key: 'events.noProducer' },
      count: { key: 'events.count', params: { count: 1 } },
      cards: [
        {
          id: 'PriceChanged',
          topic: { key: 'events.topic', params: { topic: 'PriceChanged-topic' } },
          figure: null,
          badges: [{ key: 'events.neverReceived' }, { key: 'events.noUseCase' }],
          useCases: [],
        },
      ],
    },
  ],
});
  });

  it('says how many events the filter keeps, and that none matches', () => {
    expect([eventsScreenOf(events, useCases, 'parcel').count, eventsScreenOf(events, useCases, 'nothing like it')]).toEqual([
  { key: 'events.found', params: { count: 1 } },
  {
    count: { key: 'events.found', params: { count: 0 } },
    empty: { key: 'events.noMatch' },
    groups: [],
  },
]);
  });
});

describe('the sheet of an event', () => {
  it('says the event, its figures, its use cases and each receiver with what it puts to the test', () => {
    expect(eventSheetScreenOf(events[0]!, useCases, scenarios, caseSaid)).toEqual({
  eyebrow: { key: 'events.dialog.eyebrow', params: { producer: 'orders' } },
  title: 'OrderPlaced',
  meta: { key: 'events.topic', params: { topic: 'OrderPlaced-topic' } },
  figures: [
    { value: '3', label: { key: 'events.figure.scenarios', params: { count: 3 } } },
    { value: '3 / 4', label: { key: 'events.figure.cases' } },
  ],
  useCases: [
    { name: 'Reserve the stock', count: '2 / 2', complete: true },
    { name: 'Send a receipt', count: '1 / 2', complete: false },
  ],
  receivers: [
    {
      key: 'stock.feature|Reserve',
      label: { key: 'events.receiver.trial', params: { name: 'Reserve the stock of an order', trial: 'case(nominal)' } },
    },
    {
      key: 'stock.feature|Reserve when the warehouse is down',
      label: { key: 'events.receiver.trial', params: { name: 'Reserve when the warehouse is down', trial: { list: [
              { key: 'events.systemDown', params: { system: 'warehouse-api' } },
              { key: 'events.systemDown', params: { system: 'ledger-api' } },
            ], as: 'comma' } } },
    },
    {
      key: 'mail.feature|Receipt',
      label: { key: 'events.receiver.trial', params: { name: 'Receipt', trial: 'case(event:eventRejected)' } },
    },
  ],
  empty: null,
});
  });

  it('says an event never received, without a producer', () => {
    expect(eventSheetScreenOf(events[3]!, useCases, scenarios, caseSaid)).toEqual({
  eyebrow: { key: 'events.dialog.eyebrow', params: { producer: { key: 'events.noProducer' } } },
  title: 'PriceChanged',
  meta: { key: 'events.topic', params: { topic: 'PriceChanged-topic' } },
  figures: [
    { value: '0', label: { key: 'events.figure.scenarios', params: { count: 0 } } },
    { value: '0 / 0', label: { key: 'events.figure.cases' } },
  ],
  useCases: [],
  receivers: [],
  empty: { key: 'events.neverReceived' },
});
  });
});
