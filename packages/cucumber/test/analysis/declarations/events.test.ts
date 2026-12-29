import { describe, expect, it } from 'vitest';
import { eventAddressProblems, eventSentIn, producerOfPath, readEvents, readMessageFactories, readMessageFactoryDeclarations } from '../../../src/analysis/declarations/events';

describe('the producer of an event, read on the path that declares it', () => {
  it('names the file under semantics/messages/, or its folder there', () => {
    expect(producerOfPath('test/integration/semantics/messages/customers.ts')).toBe('customers');
    expect(producerOfPath('test/integration/semantics/messages/inventory/stock.ts')).toBe('inventory');
  });

  it('names the producer of a Windows path too', () => {
    expect(producerOfPath('test\\integration\\semantics\\messages\\customers.ts')).toBe('customers');
  });

  it('names none for an event declared elsewhere, in an action of a domain', () => {
    expect(producerOfPath('test/integration/semantics/domains/order/actions.ts')).toBeUndefined();
  });
});

describe('readEvents', () => {
  it('reads an event by its address, the factory it names and its line', () => {
    const source = `import { Messages } from '@semantic-cucumber/cucumber';

export const orderConfirmed = Messages.create<OrderConfirmation>({
  topic: 'inventory',
  name: 'OrderConfirmed',
  factory: 'customers',
  key: (payload) => payload.orderId,
});
`;

    expect(readEvents(source)).toEqual([{ name: 'orderConfirmed', id: 'OrderConfirmed', topic: 'inventory', factory: 'customers', line: 3 }]);
  });

  it('reads type arguments however they nest', () => {
    const source = `export const orderShipped = Messages.create<ParcelShipped & { at: () => Date }>({ topic: 'live', name: 'orderShipped' });`;

    expect(readEvents(source)).toEqual([{ name: 'orderShipped', id: 'orderShipped', topic: 'live', line: 1 }]);
  });

  it('reads an event declared in the message entry of an action, under the action', () => {
    const source = `const notifyShortage = UseCases.create({
  description: 'Warn of a stock shortage',
  message: Messages.create<Shortage>({ topic: 'inventory', name: 'StockShortage' }),
});`;

    expect(readEvents(source)).toEqual([{ name: 'notifyShortage', id: 'StockShortage', topic: 'inventory', line: 3 }]);
  });

  it('gives an event the domain of its folder only inside one', () => {
    const source = `const e = Messages.create({ topic: 't', name: 'X' });`;

    expect(readEvents(source, { domain: 'stockLevels' })[0]?.domain).toBe('stockLevels');
    expect(readEvents(source)[0]?.domain).toBeUndefined();
  });

  it('gives an event the producer of the file that declares it, when one does', () => {
    const source = `const e = Messages.create({ topic: 't', name: 'X' });`;

    expect(readEvents(source, { producer: 'customers' })[0]?.producer).toBe('customers');
    expect(readEvents(source)[0]?.producer).toBeUndefined();
  });

  it('leaves out an event whose address is not written in plain', () => {
    expect(readEvents(`const e = Messages.create({ topic: 'sync', name: computeEvent() });`)).toEqual([]);
  });

  it('reads no event in a comment, nor in what is not an Messages.create', () => {
    expect(readEvents(`// const ghost = Messages.create({ topic: 't', name: 'Ghost' });`)).toEqual([]);
    expect(readEvents(`const a = UseCases.create({ description: 'x', http: { route: { method: 'GET', path: '/' }, access: 'public', exec: () => 0 } });`)).toEqual([]);
  });
});

describe('eventAddressProblems', () => {
  // The report, the cross-service map and check read the address without running.
  it('names an event whose topic or name is not a literal, at its line', () => {
    const source = `const fine = Messages.create({ topic: 'sync', name: 'Synced' });
const computed = Messages.create({ topic: TOPIC, name: 'Moved' });
const missing = Messages.create({ topic: 'sync' });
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
  .withBus({ url, messageFactories: { customersMessage: (messageName, payload) => ({ type: messageName, payload }), 'carrier': toCarrier } })
  .withPush('websocket', { url: '**/live', messageFactories: { relay: (messageName, payload) => ({ type: messageName, ...payload }) } });`;

    expect(readMessageFactories(source)).toEqual(['customersMessage', 'carrier', 'relay']);
  });

  it.each([
    ['an escaped apostrophe', `carrier: () => ({ label: 'the customer\\'s order' }), relay: build`],
    ['an escaped double quote', `carrier: () => ({ label: "a \\"new\\" order" }), relay: build`],
    ['a template holding a template', 'carrier: () => ({ label: `order ${`number ${1}`}` }), relay: build'],
    ['a quote escaped outside any string', `carrier: (label) => label.replace(/\\'/g, ''), relay: build`],
  ])('reads the names after %s', (_, factories) => {
    expect(readMessageFactories(`initSemantics({ messageFactories: { ${factories} } })`)).toEqual(['carrier', 'relay']);
  });
});

describe('the message factories a channel declares, with what they do', () => {
  it('reads each factory as the channel writes it, and its line', () => {
    const source = `const infra = back({ baseUrl })
  .withBus({ url, messageFactories: { customersMessage: (messageName, payload) => ({ type: messageName, payload }) } })
  .withPush('websocket', { url: '**/live', messageFactories: { relay: (messageName, payload) => ({ type: messageName, ...payload }) } });`;

    expect(readMessageFactoryDeclarations(source)).toEqual([
      { name: 'customersMessage', written: 'customersMessage: (messageName, payload) => ({ type: messageName, payload })', line: 2 },
      { name: 'relay', written: 'relay: (messageName, payload) => ({ type: messageName, ...payload })', line: 3 },
    ]);
  });

  it('adds the function a factory names, when the file declares it, the factory keeping its own line', () => {
    const source = `const toCarrier = (messageName: string, payload: unknown) => ({ kind: messageName, body: payload });

back({ baseUrl }).withBus({ url, messageFactories: { carrier: toCarrier, avro: avroEncoder } });`;

    expect(readMessageFactoryDeclarations(source)).toEqual([
      { name: 'carrier', written: 'carrier: toCarrier', line: 3, code: 'const toCarrier = (messageName: string, payload: unknown) => ({ kind: messageName, body: payload });' },
      { name: 'avro', written: 'avro: avroEncoder', line: 3 },
    ]);
  });
});

describe('the event a step delivers', () => {
  it('reads the event of incoming.deliver(…)', () => {
    expect(eventSentIn('(incoming, { docString }) => incoming.deliver(orderConfirmed, docString)')).toBe('orderConfirmed');
  });
});

describe('an event that names its bus', () => {
  it('reads the bus with its address', () => {
    const source = `export const auditRequested = Messages.create({ bus: 'audit', topic: 'audits', name: 'AuditRequested' });`;

    expect(readEvents(source)).toEqual([{ name: 'auditRequested', id: 'AuditRequested', topic: 'audits', bus: 'audit', line: 1 }]);
  });

  it('names a bus not written in plain, rather than taking the event for one of the default bus', () => {
    const source = `export const auditRequested = Messages.create({ bus: AUDIT, topic: 'audits', name: 'AuditRequested' });`;

    expect(eventAddressProblems(source)).toEqual([{ name: 'auditRequested', line: 1 }]);
    expect(readEvents(source)).toEqual([]);
  });

  it('reads the name of the declaration itself, not one nested before it', () => {
    const source = `export const orderPlaced = Messages.create({ key: (order) => ({ name: 'nested' }).name, topic: 'orders', name: 'OrderPlaced' });`;

    expect(readEvents(source).map(({ id }) => id)).toEqual(['OrderPlaced']);
  });

  it('keeps every field that follows a comment at the end of a line', () => {
    const source = [
      'export const orderPlaced = Messages.create({ // our message',
      "  topic: 'orders', // where it goes",
      "  name: 'OrderPlaced', // what it is",
      "  factory: 'carrier', // who shapes it",
      "  bus: 'audit',",
      '});',
    ].join('\n');

    expect(readEvents(source)).toMatchObject([{ id: 'OrderPlaced', topic: 'orders', factory: 'carrier', bus: 'audit' }]);
  });

  // What a regular expression or a nested template holds is no code: a `/*`, a `//`, a bracket there opens nothing.
  it.each([
    ['a comment opener in a regular expression above', String.raw`const clean = (text) => text.replace(/[/*]/g, '');`, ''],
    ['a comment opener in the key', '', String.raw`key: (p) => p.id.replace(/[/*]+$/, ''), `],
    ['slashes in a nested template', '', 'key: (p) => `${p.a ? `//${p.a}` : \'\'}`, '],
    ['an unpaired parenthesis in the key', '', String.raw`key: (p) => p.id.split(/\(/)[0], `],
    ['an unpaired brace in the key', '', String.raw`key: (p) => p.id.replace(/\}/g, ''), `],
  ])('reads every field of a declaration that holds %s', (_case, above, key) => {
    const source = `${above}\nexport const orderPlaced = Messages.create({ ${key}topic: 'orders', name: 'OrderPlaced', factory: 'carrier', bus: 'audit' });`;

    expect(readEvents(source)).toMatchObject([{ id: 'OrderPlaced', topic: 'orders', factory: 'carrier', bus: 'audit' }]);
    expect(eventAddressProblems(source)).toEqual([]);
  });

  it.each(['/queue/orders', '*', '*.created', '//shared'])('reads an address written %s, a string being no comment', (written) => {
    const source = `export const orderPlaced = Messages.create({ topic: '${written}', name: '${written}', factory: '${written}', bus: '${written}' });`;

    expect(readEvents(source)).toMatchObject([{ id: written, topic: written, factory: written, bus: written }]);
  });

  it.each([
    ['a line comment', '// stars.\n  /[/*]/g'],
    ['a block comment', "t.replace(/* why */ /[/*]/g, '')"],
    ['a comment and an apostrophe', "// the apostrophe.\n  /'/g"],
    ['a plus', "'a' + /[/*]/.source"],
  ])('reads a declaration after a regular expression that follows %s', (_case, expression) => {
    const source = `const clean = (t) => [\n  ${expression},\n];\nexport const orderPlaced = Messages.create({ topic: 'orders', name: 'OrderPlaced' });`;

    expect(readEvents(source)).toMatchObject([{ id: 'OrderPlaced', topic: 'orders' }]);
  });

  it('takes for the name what the field itself writes, not a literal further in its value', () => {
    const source = `export const orderPlaced = Messages.create({ topic: 'orders', name: pick({ name: 'Nested' }) });`;

    expect(readEvents(source)).toEqual([]);
    expect(eventAddressProblems(source)).toHaveLength(1);
  });
});

