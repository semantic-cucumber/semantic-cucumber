import { describe, expect, it } from 'vitest';
import { eventAddressProblems, eventSentIn, producerOfPath, readEvents, readMessageFactories, readMessageFactoryDeclarations } from '../../../src/analysis/declarations/events';

describe('the producer of an event, read on the path that declares it', () => {
  it('names the file under semantics/events/, or its folder there', () => {
    expect(producerOfPath('test/integration/semantics/events/customers.ts')).toBe('customers');
    expect(producerOfPath('test/integration/semantics/events/inventory/stock.ts')).toBe('inventory');
  });

  it('names the producer of a Windows path too', () => {
    expect(producerOfPath('test\\integration\\semantics\\events\\customers.ts')).toBe('customers');
  });

  it('names none for an event declared elsewhere, in an action of a domain', () => {
    expect(producerOfPath('test/integration/semantics/domains/order/actions.ts')).toBeUndefined();
  });
});

describe('readEvents', () => {
  it('reads an event by its address, the factory it names and its line', () => {
    const source = `import { Events } from '@semantic-cucumber/cucumber';

export const orderConfirmed = Events.message<OrderConfirmation>({
  topic: 'inventory',
  event: 'OrderConfirmed',
  factory: 'customers',
  key: (payload) => payload.orderId,
});
`;

    expect(readEvents(source)).toEqual([{ name: 'orderConfirmed', id: 'OrderConfirmed', topic: 'inventory', factory: 'customers', line: 3 }]);
  });

  it('reads type arguments however they nest', () => {
    const source = `export const orderShipped = Events.message<ParcelShipped & { at: () => Date }>({ topic: 'live', event: 'orderShipped' });`;

    expect(readEvents(source)).toEqual([{ name: 'orderShipped', id: 'orderShipped', topic: 'live', line: 1 }]);
  });

  it('reads an event declared in the message entry of an action, under the action', () => {
    const source = `const notifyShortage = UseCases.create({
  description: 'Warn of a stock shortage',
  message: Events.message<Shortage>({ topic: 'inventory', event: 'StockShortage' }),
});`;

    expect(readEvents(source)).toEqual([{ name: 'notifyShortage', id: 'StockShortage', topic: 'inventory', line: 3 }]);
  });

  it('gives an event the domain of its folder only inside one', () => {
    const source = `const e = Events.message({ topic: 't', event: 'X' });`;

    expect(readEvents(source, { domain: 'stockLevels' })[0]?.domain).toBe('stockLevels');
    expect(readEvents(source)[0]?.domain).toBeUndefined();
  });

  it('gives an event the producer of the file that declares it, when one does', () => {
    const source = `const e = Events.message({ topic: 't', event: 'X' });`;

    expect(readEvents(source, { producer: 'customers' })[0]?.producer).toBe('customers');
    expect(readEvents(source)[0]?.producer).toBeUndefined();
  });

  it('leaves out an event whose address is not written in plain', () => {
    expect(readEvents(`const e = Events.message({ topic: 'sync', event: computeEvent() });`)).toEqual([]);
  });

  it('reads no event in a comment, nor in what is not an Events.message', () => {
    expect(readEvents(`// const ghost = Events.message({ topic: 't', event: 'Ghost' });`)).toEqual([]);
    expect(readEvents(`const a = UseCases.create({ description: 'x', http: { route: { method: 'GET', path: '/' }, access: 'public', exec: () => 0 } });`)).toEqual([]);
  });
});

describe('eventAddressProblems', () => {
  // The report, the cross-service map and check read the address without running.
  it('names an event whose topic or event is not a literal, at its line', () => {
    const source = `const fine = Events.message({ topic: 'sync', event: 'Synced' });
const computed = Events.message({ topic: TOPIC, event: 'Moved' });
const missing = Events.message({ topic: 'sync' });
`;

    expect(eventAddressProblems(source)).toEqual([
      { line: 2, name: 'computed' },
      { line: 3, name: 'missing' },
    ]);
  });
});

describe('readMessageFactories', () => {
  it('reads the names of the factories a channel declares', () => {
    const source = `const infra = back({ baseUrl })
  .withBus({ url, messageFactories: { customersMessage: (eventName, payload) => ({ type: eventName, payload }), 'carrier': toCarrier } })
  .withPush('websocket', { url: '**/live', messageFactories: { relay: (eventName, payload) => ({ type: eventName, ...payload }) } });`;

    expect(readMessageFactories(source)).toEqual(['customersMessage', 'carrier', 'relay']);
  });
});

describe('the message factories a channel declares, with what they do', () => {
  it('reads each factory as the channel writes it, and its line', () => {
    const source = `const infra = back({ baseUrl })
  .withBus({ url, messageFactories: { customersMessage: (eventName, payload) => ({ type: eventName, payload }) } })
  .withPush('websocket', { url: '**/live', messageFactories: { relay: (eventName, payload) => ({ type: eventName, ...payload }) } });`;

    expect(readMessageFactoryDeclarations(source)).toEqual([
      { name: 'customersMessage', written: 'customersMessage: (eventName, payload) => ({ type: eventName, payload })', line: 2 },
      { name: 'relay', written: 'relay: (eventName, payload) => ({ type: eventName, ...payload })', line: 3 },
    ]);
  });

  it('adds the function a factory names, when the file declares it, the factory keeping its own line', () => {
    const source = `const toCarrier = (eventName: string, payload: unknown) => ({ kind: eventName, body: payload });

back({ baseUrl }).withBus({ url, messageFactories: { carrier: toCarrier, avro: avroEncoder } });`;

    expect(readMessageFactoryDeclarations(source)).toEqual([
      { name: 'carrier', written: 'carrier: toCarrier', line: 3, code: 'const toCarrier = (eventName: string, payload: unknown) => ({ kind: eventName, body: payload });' },
      { name: 'avro', written: 'avro: avroEncoder', line: 3 },
    ]);
  });
});

describe('the event a step delivers', () => {
  it('reads the event of incoming.deliver(…)', () => {
    expect(eventSentIn('(incoming, { docString }) => incoming.deliver(orderConfirmed, docString)')).toBe('orderConfirmed');
  });
});
