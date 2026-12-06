import { describe, expect, it } from 'vitest';
import {
  eventReceivers,
  filterEvents,
  groupEventsByProducer,
  useCasesOfEvent,
  type EventReading,
  type EventScenarioReading,
} from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/events/event-view';

const event = (over: Partial<EventReading> & Pick<EventReading, 'id'>): EventReading => ({
  topic: 'setup',
  domain: 'warehouse',
  scenarios: 1,
  useCases: [],
  covered: true,
  ...over,
});

describe('the Events view cards', () => {
  it('groups the events by their producer, alphabetically, and sorts each group by name', () => {
    const groups = groupEventsByProducer([
      event({ id: 'AddressRejected', producer: 'customers' }),
      event({ id: 'ProductsStocked', producer: 'inventory' }),
      event({ id: 'AddressAccepted', producer: 'customers' }),
    ]);

    expect(groups.map((group) => [group.producer, group.events.map((member) => member.id)])).toEqual([
      ['customers', ['AddressAccepted', 'AddressRejected']],
      ['inventory', ['ProductsStocked']],
    ]);
  });

  it('puts the events no producer declares last, after every producer', () => {
    const groups = groupEventsByProducer([event({ id: 'Shortage' }), event({ id: 'Zeta', producer: 'zeta' })]);

    expect(groups.map((group) => group.producer)).toEqual(['zeta', undefined]);
  });

  it('finds an event by its name, its topic or its domain, ignoring case', () => {
    const events = [
      event({ id: 'WarehouseAttached', topic: 'setup', domain: 'warehouseSync' }),
      event({ id: 'ProductsStocked', topic: 'product', domain: 'productNotifications' }),
    ];

    expect(filterEvents(events, 'attached').map((found) => found.id)).toEqual(['WarehouseAttached']);
    expect(filterEvents(events, 'PRODUCT').map((found) => found.id)).toEqual(['ProductsStocked']);
    expect(filterEvents(events, 'notifications').map((found) => found.id)).toEqual(['ProductsStocked']);
  });

  it('finds an event by its producer', () => {
    const events = [event({ id: 'AddressRequested', producer: 'customers' }), event({ id: 'ProductsStocked', producer: 'inventory' })];

    expect(filterEvents(events, 'invent').map((found) => found.id)).toEqual(['ProductsStocked']);
  });

  it('keeps every event when the filter is blank', () => {
    expect(filterEvents([event({ id: 'A' }), event({ id: 'B' })], '  ')).toHaveLength(2);
  });

  it('names the use cases an event triggers, each with its expected cases counted, a zero included', () => {
    const received = event({ id: 'OrderConfirmed', useCases: ['Mail the confirmation', 'Prepare the shipment'] });
    const useCases = [
      {
        name: 'Mail the confirmation',
        eventCases: [
          { kind: 'nominal', expected: true, covered: true, scenarios: 1 },
          { kind: 'inputDown', expected: true, covered: false, scenarios: 0 },
          { kind: 'ignored', expected: false, covered: true, scenarios: 2 },
        ],
      },
      { name: 'Prepare the shipment', eventCases: [{ kind: 'nominal', expected: true, covered: false, scenarios: 0 }] },
    ];

    expect(useCasesOfEvent(received, useCases)).toEqual([
      { name: 'Mail the confirmation', covered: 1, expected: 2 },
      { name: 'Prepare the shipment', covered: 0, expected: 1 },
    ]);
  });
});

const receiver = (over: Partial<EventScenarioReading> & Pick<EventScenarioReading, 'key'>): EventScenarioReading => ({
  events: ['WarehouseAttached'],
  failures: [],
  ...over,
});

describe('the dialog of an event', () => {
  it('lists only the scenarios that receive the event, nominal first, then a dependency down, then ignored', () => {
    const receivers = eventReceivers(
      'WarehouseAttached',
      [
        receiver({ key: 'ignored', case: 'ignored' }),
        receiver({ key: 'down', case: 'inputDown' }),
        receiver({ key: 'elsewhere', events: ['WarehouseDetached'], case: 'nominal' }),
        receiver({ key: 'nominal', case: 'nominal' }),
      ],
    );

    expect(receivers.map((scenario) => scenario.key)).toEqual(['nominal', 'down', 'ignored']);
  });

  it('names the dependency a scenario makes fail, and none when the model does not carry it', () => {
    const receivers = eventReceivers(
      'WarehouseAttached',
      [
        receiver({ key: 'order lookup fails', case: 'inputDown', failures: [{ system: 'orderApi', family: 'partner' }] }),
        receiver({ key: 'enable call fails', case: 'inputDown' }),
      ],
    );

    expect(receivers.map((scenario) => [scenario.key, scenario.failingSystems])).toEqual([
      ['order lookup fails', ['orderApi']],
      ['enable call fails', []],
    ]);
  });

  it('names a system the scenario puts down though the use case only writes to it', () => {
    const receivers = eventReceivers('WarehouseAttached', [
      receiver({ key: 'mail fails', case: 'inputDown', failures: [{ system: 'mail:outbox', family: 'mail' }] }),
    ]);

    expect(receivers[0]?.failingSystems).toEqual(['mail:outbox']);
  });

  it('leaves out a system whose outage the run never met: nothing fell there', () => {
    const receivers = eventReceivers('WarehouseAttached', [
      receiver({ key: 'two outages', case: 'inputDown', failures: [{ system: 'mail:outbox', family: 'mail', outage: 'met' }, { system: 'carrier', family: 'partner', outage: 'missed' }] }),
    ]);

    expect(receivers[0]?.failingSystems).toEqual(['mail:outbox']);
  });
});
