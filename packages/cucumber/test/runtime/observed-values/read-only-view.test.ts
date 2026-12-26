import assert from 'node:assert/strict';
import { inspect, isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { dataOf, readOnlyView, showDataInMessage } from '../../../src/runtime/observed-values/read-only-view';
import { frozenDeep, someOrders, type Order } from './orders';

function viewOf<T extends object>(data: T): T {
  return readOnlyView(data, { read: (key) => Reflect.get(data, key), name: () => 'the orders created' });
}

describe.each([
  ['data a driver left open', someOrders()],
  ['data a driver froze', frozenDeep(someOrders())],
])('a view of %s', (_told, data: Order[]) => {
  const orders = viewOf(data);
  const order = viewOf(data[0]!);

  it('is an array where the data is one, and an object where it is one', () => {
    expect(Array.isArray(orders)).toBe(true);
    expect(Array.isArray(order)).toBe(false);
    expect(orders.length).toBe(3);
  });

  it('has the keys of the data, and none of its own', () => {
    expect(Object.keys(order)).toEqual(['id', 'sku', 'quantity', 'status', 'placedAt', 'lines']);
    expect(Object.keys(orders)).toEqual(['0', '1', '2']);
    expect('sku' in order).toBe(true);
    expect('total' in order).toBe(false);
    expect(Object.entries(order)).toEqual(Object.entries(data[0]!));
  });

  it('is copied, spread and iterated as the data is', () => {
    expect({ ...order }).toEqual(data[0]);
    expect([...orders]).toEqual(data);
    expect(Array.from(orders)).toEqual(data);
    const [first, ...others] = orders;
    expect(first).toBe(data[0]);
    expect(others).toEqual(data.slice(1));
    const seen: string[] = [];
    for (const each of orders) seen.push(each.id);
    expect(seen).toEqual(['o-1', 'o-2', 'o-3']);
  });

  it('is written out as the data is', () => {
    expect(JSON.stringify(orders)).toBe(JSON.stringify(data));
    expect(inspect(orders, { depth: 4 })).toBe(inspect(data, { depth: 4 }));
    expect(inspect({ read: order })).toBe(inspect({ read: data[0] }));
  });

  it('is shown as the data is by an assertion of Node that fails on it', () => {
    const failure = (verify: () => void): string => {
      try {
        verify();
        return 'passed';
      } catch (error) {
        showDataInMessage(error);
        return (error as Error).message;
      }
    };
    const teapot = { ...data[0], sku: 'TEAPOT-07' };

    expect(failure(() => assert.deepStrictEqual(order, teapot))).toBe(failure(() => assert.deepStrictEqual(data[0], teapot)));
    expect(failure(() => assert.deepStrictEqual(orders, []))).toBe(failure(() => assert.deepStrictEqual(data, [])));
  });

  it('is shown with its holes and without a prototype where the data has them', () => {
    const sparse = ['MUG-01', , 'LAMP-03'];
    const bare = Object.assign(Object.create(null) as object, { sku: 'MUG-01' });

    expect(inspect(viewOf(sparse))).toBe(inspect(sparse));
    expect(inspect(viewOf(bare))).toBe(inspect(bare));
  });

  it('equals the data for a deep comparison, whichever side it stands on', () => {
    assert.deepStrictEqual(orders, data);
    assert.deepStrictEqual(data, orders);
    expect(isDeepStrictEqual(order, data[0])).toBe(true);
    expect(orders).toEqual(data);
  });

  it.each<[string, (written: Order[]) => unknown]>([
    ['push', (written) => written.push(written[0]!)],
    ['pop', (written) => written.pop()],
    ['shift', (written) => written.shift()],
    ['unshift', (written) => written.unshift(written[0]!)],
    ['splice', (written) => written.splice(0, 1)],
    ['sort', (written) => written.sort((first, second) => second.quantity - first.quantity)],
    ['reverse', (written) => written.reverse()],
    ['fill', (written) => written.fill(written[0]!)],
    ['copyWithin', (written) => written.copyWithin(0, 1)],
    ['an element set', (written) => (written[0] = written[1]!)],
    ['a length set', (written) => (written.length = 0)],
    ['an element deleted', (written) => delete written[0]],
    ['a property defined', (written) => Object.defineProperty(written, 'extra', { value: 1 })],
    ['a freeze', (written) => Object.freeze(written)],
    ['a prototype set', (written) => Object.setPrototypeOf(written, null)],
  ])('refuses %s, naming what it is a view of', (_writing, write) => {
    expect(() => write(orders)).toThrow(new TypeError('Cannot write to the orders created. What was observed in a Then is read-only.'));
    expect(data).toHaveLength(3);
  });

  it('refuses a field written on an object', () => {
    expect(() => (order.status = 'SHIPPED')).toThrow(TypeError);
    expect(() => Object.assign(order, { status: 'SHIPPED' })).toThrow(TypeError);
    expect(data[0]!.status).toBe('PAID');
  });

  it('gives back the data to what needs it bare', () => {
    expect(dataOf(orders)).toBe(data);
    expect(dataOf(data)).toBe(data);
    expect(dataOf('MUG-01')).toBe('MUG-01');
    expect(structuredClone(dataOf(orders))).toEqual(data);
  });
});

describe('a view of an empty array', () => {
  const none = viewOf<Order[]>([]);

  it.each<[string, (written: Order[]) => unknown]>([
    ['pop', (written) => written.pop()],
    ['shift', (written) => written.shift()],
    ['splice', (written) => written.splice(0)],
    ['a length set', (written) => (written.length = 0)],
  ])('refuses %s, though it would change nothing', (_writing, write) => {
    expect(() => write(none)).toThrow(TypeError);
  });
});

describe('a view of an object whose field is computed when read', () => {
  const call = {
    path: '/orders',
    get body(): unknown {
      throw new Error('The body is no JSON.');
    },
  };

  it('is shown with the fields the data names by a symbol', () => {
    const tagged = { sku: 'MUG-01', [Symbol.for('origin')]: 'catalog' };

    expect(inspect(viewOf(tagged))).toBe(inspect(tagged));
  });

  it('computes nothing until the field is read', () => {
    const seen = viewOf(call);

    expect(seen.path).toBe('/orders');
    expect(inspect(seen)).toBe(inspect(call));
    expect(() => seen.body).toThrow('The body is no JSON.');
  });
});

describe('a failed assertion on a view, whose error cannot be written', () => {
  const failureOnAView = (): assert.AssertionError => {
    try {
      assert.deepStrictEqual(viewOf(someOrders()), []);
    } catch (error) {
      return error as assert.AssertionError;
    }
    throw new Error('The assertion passed.');
  };

  it('is left as it is when the error is frozen', () => {
    const failure = Object.freeze(failureOnAView());
    const { message, stack } = failure;

    expect(() => showDataInMessage(failure)).not.toThrow();
    expect([failure.message, failure.stack]).toEqual([message, stack]);
  });

  it('is left as it is when its message alone is read-only', () => {
    const failure = failureOnAView();
    const { message, stack } = failure;
    Object.defineProperty(failure, 'message', { value: message, writable: false });

    expect(() => showDataInMessage(failure)).not.toThrow();
    expect([failure.message, failure.stack]).toEqual([message, stack]);
  });

  it('shows the data in its message when its stack alone is read-only', () => {
    const failure = failureOnAView();
    const { stack } = failure;
    Object.defineProperty(failure, 'stack', { value: stack, writable: false });

    expect(() => showDataInMessage(failure)).not.toThrow();
    expect(failure.message).toBe(new assert.AssertionError({ actual: someOrders(), expected: [], operator: 'deepStrictEqual' }).message);
    expect(failure.stack).toBe(stack);
  });
});
