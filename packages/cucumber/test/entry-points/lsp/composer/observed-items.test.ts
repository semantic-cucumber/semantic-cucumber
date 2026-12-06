import { CATALOGS, createTranslator } from '../../../../src/i18n';
import { describe, expect, it } from 'vitest';
import { observedItem, stepWords } from '../../../../src/entry-points/lsp/composer/observed-items';

const translate = createTranslator(CATALOGS.en, 'en');

describe('the words of a step a value may come from', () => {
  it('are its quoted values and its numbers', () => {
    expect(stepWords('the order "o-1042" exposes the product "mug-blue" named "Blue mug"')).toEqual(['o-1042', 'mug-blue', 'Blue mug']);
    expect(stepWords('Alice receives 200')).toEqual(['200']);
  });
});

describe('a row an act touched, to check in a Then', () => {
  const cancelled = {
    kind: 'row' as const,
    database: 'default',
    table: 'orders',
    change: 'updated' as const,
    key: { id: 'o-1' },
    before: { id: 'o-1', status: 'CONFIRMED', sku: 'mug-blue' },
    after: { id: 'o-1', status: 'CANCELLED', sku: 'mug-blue' },
    systemKey: 'db:orders',
    part: 'orders',
  };

  it('reads its verb from its change, names its system and its table, and ticks the fields a word of the step names', () => {
    expect(observedItem(cancelled, '4:0', 'then', stepWords('the order "o-1" is now "CANCELLED"'), translate)).toEqual({
      id: '4:0',
      family: 'db',
      title: 'orders · row updated',
      verb: 'updatedIn',
      system: { key: 'db:orders', part: 'orders' },
      fields: [
        { name: 'id', value: 'o-1', word: 'o-1', checked: true },
        { name: 'status', value: 'CANCELLED', word: 'CANCELLED', checked: true },
        { name: 'sku', value: 'mug-blue', checked: false },
      ],
      decisions: 0,
      proposals: 2,
    });
  });

  it('reads a created row as createdIn, a removed one as removedFrom, the latter by the values it had', () => {
    const created = observedItem({ ...cancelled, change: 'created', before: undefined }, '4:1', 'then', [], translate);
    const removed = observedItem({ ...cancelled, change: 'removed', after: undefined }, '4:2', 'then', [], translate);

    expect([created.verb, created.title]).toEqual(['createdIn', 'orders · row created']);
    expect([removed.verb, removed.fields.map((field) => field.value)]).toEqual(['removedFrom', ['o-1', 'CONFIRMED', 'mug-blue']]);
  });

  it('leaves the system of a table no view declares to name, a decision that blocks', () => {
    const undeclared = observedItem({ kind: 'row', database: 'default', table: 'order_history', change: 'created', after: { warehouse_id: 'w-1' } }, '4:3', 'then', [], translate);

    expect([undeclared.system, undeclared.decisions]).toEqual([undefined, 1]);
  });

  it('reads a row a Given wrote as the state it sets up', () => {
    expect(observedItem({ ...cancelled, change: 'created', before: undefined }, '1:0', 'given', [], translate).verb).toBe('applyIn');
  });
});

describe('a mock a legacy Given posted', () => {
  const products = {
    kind: 'mock' as const,
    change: 'posted' as const,
    id: 'm-2',
    name: 'product-for-order-o-1042',
    method: 'POST',
    path: { kind: 'urlPath' as const, value: '/catalog/internal/orders/o-1042/products' },
    response: { status: 200, body: [{ name: 'Blue mug', sku: 'mug-blue', order_id: 'o-1042', type: 'mug' }] },
  };
  const words = stepWords('the order "o-1042" exposes the product "mug-blue" named "Blue mug"');

  it('proposes the route with the value of the step as a parameter, named after the field that holds it, and the operation after the mock', () => {
    expect(observedItem(products, '2:0', 'given', words, translate)).toEqual({
      id: '2:0',
      family: 'api',
      title: 'POST /catalog/internal/orders/o-1042/products',
      verb: 'answers',
      fields: [
        { name: 'name', value: 'Blue mug', word: 'Blue mug', checked: true },
        { name: 'sku', value: 'mug-blue', word: 'mug-blue', checked: true },
        { name: 'order_id', value: 'o-1042', word: 'o-1042', checked: true },
        { name: 'type', value: 'mug', checked: false },
      ],
      route: { observed: '/catalog/internal/orders/o-1042/products', proposed: '/catalog/internal/orders/:orderId/products' },
      operation: 'productForOrder',
      decisions: 1,
      proposals: 5,
    });
  });

  it('proposes nothing of the route nor of the operation of a declared one', () => {
    const declared = observedItem({ ...products, systemKey: 'inventory:products', part: 'orderProducts' }, '2:0', 'given', words, translate);

    expect([declared.system, declared.route, declared.operation, declared.decisions]).toEqual([{ key: 'inventory:products', part: 'orderProducts' }, undefined, undefined, 0]);
  });
});

describe('a route proposed for a call no operation declares', () => {
  it('names a parameter after the field that holds the value, its own case kept', () => {
    const call = observedItem(
      { kind: 'call', method: 'GET', path: '/v1/orders/o-1', response: { status: 200, body: { orderId: 'o-1' } }, count: 1, body: { orderId: 'o-1' } },
      '3:0',
      'when',
      ['o-1'],
      translate,
    );

    expect([call.route, call.operation]).toEqual([{ observed: '/v1/orders/o-1', proposed: '/v1/orders/:orderId' }, 'getOrders']);
  });
});

describe('a call and a message an act made', () => {
  it('reads a call the mock server received as requested, with the fields of its body', () => {
    const release = observedItem(
      { kind: 'call', host: 'partners:8080', method: 'POST', path: '/releases', body: { orderId: 'o-1', quantity: 1 }, count: 1, matched: true, systemKey: 'inventory:reservations', part: 'releaseStock' },
      '4:4',
      'when',
      stepWords('inventory is asked to release 1 "mug-blue" of the order "o-1"'),
      translate,
    );

    expect([release.family, release.title, release.verb, release.fields]).toEqual([
      'api',
      'POST partners:8080/releases',
      'requested',
      [
        { name: 'orderId', value: 'o-1', word: 'o-1', checked: true },
        { name: 'quantity', value: '1', word: '1', checked: true },
      ],
    ]);
  });

  it('reads a message as sent, under its declared topic, with the fields of its value', () => {
    const cancelled = observedItem(
      { kind: 'message', topic: 'shop.orders', partition: 0, key: 'o-1', value: { type: 'OrderCancelled', payload: { orderId: 'o-1' } }, encoding: 'json', systemKey: 'bus:orders' },
      '4:5',
      'when',
      ['o-1'],
      translate,
    );

    expect([cancelled.family, cancelled.title, cancelled.verb, cancelled.system, cancelled.fields]).toEqual([
      'messages',
      'shop.orders',
      'sent',
      { key: 'bus:orders' },
      [
        { name: 'type', value: 'OrderCancelled', checked: false },
        { name: 'payload.orderId', value: 'o-1', word: 'o-1', checked: true },
      ],
    ]);
  });
});
