import { describe, expect, it } from 'vitest';
import { observed, type Subject } from '../../../src/runtime/observed-values/observed';
import { describeProvenance, readingOf, type ProofNature } from '../../../src/runtime/observed-values/provenance';
import { dataOf } from '../../../src/runtime/observed-values/read-only-view';
import { frozenDeep, someOrders, type Order } from './orders';

type Selecting<T> = T[] & {
  where(expected: unknown): Selecting<T>;
  toSorted(compare: (first: T, second: T) => number): T[];
  toReversed(): T[];
};

const DATA = someOrders();
const created = readingOf('the orders created');
const subjectItself = (subject: Subject): Subject => subject;
const view = (data: Order[] = DATA, reading = created) => observed(data, reading, subjectItself) as Selecting<Order>;
const subjectOf = (seen: unknown): Subject => (seen as { should: Subject }).should;
const told = (seen: unknown): string => describeProvenance(subjectOf(seen).provenance);
const natureOf = (seen: unknown): ProofNature => subjectOf(seen).provenance.nature;

describe('what a Then observed', () => {
  it('hands should the data and where it comes from', () => {
    const orders = view();

    expect(subjectOf(orders).data).toBe(DATA);
    expect(told(orders)).toBe('the orders created');
    expect(natureOf(orders)).toBe('selection');
  });

  it('is observed in each of its parts, which name the path to them', () => {
    const orders = view();

    expect(subjectOf(orders[1]).data).toBe(DATA[1]);
    expect(told(orders[1])).toBe('the orders created, [1]');
    expect(told(orders[1]!.lines[0])).toBe('the orders created, [1].lines[0]');
    expect(natureOf(orders[1]!.lines[0])).toBe('selection');
  });

  it('gives a scalar and a date as they are', () => {
    const orders = view();

    expect(orders[0]!.id).toBe('o-1');
    expect(orders[0]!.placedAt).toBe(DATA[0]!.placedAt);
  });

  it('gives one view of one part, however it is reached', () => {
    const orders = view();

    expect(orders[0]).toBe(orders[0]);
    expect(orders[1]!.lines).toBe(orders[1]!.lines);
    expect(orders.find((order) => order.id === 'o-2')).toBe(orders[1]);
    expect(orders.at(-1)).toBe(orders[2]);
    expect(orders.filter((order) => order.status === 'PAID')[1]).toBe(orders[1]);
  });

  it('gives observed elements to the function of any method of an array', () => {
    const orders = view();
    const places = ['the orders created, [0]', 'the orders created, [1]', 'the orders created, [2]'];
    const walked: string[] = [];
    const iterated: string[] = [];

    orders.forEach((order) => walked.push(told(order)));
    for (const order of orders) iterated.push(told(order));

    expect(walked).toEqual(places);
    expect(iterated).toEqual(places);
    expect(orders.every((order, index) => told(order) === places[index])).toBe(true);
    expect(orders.reduce((all: string[], order) => [...all, told(order)], [])).toEqual(places);
  });

  it('reads data a driver froze', () => {
    const orders = view(frozenDeep(someOrders()));

    expect(told(orders.filter((order) => order.status === 'PAID')[1]!.lines[1])).toBe('the orders created, [1].lines[1]');
  });

  it('gives an instance of a class as it is, whose methods read private fields a view does not have', () => {
    class Money {
      readonly #cents: number;
      constructor(cents: number) {
        this.#cents = cents;
      }
      equals(other: Money): boolean {
        return this.#cents === other.#cents;
      }
    }
    const rows = observed([{ total: new Money(500) }, { total: new Money(500) }], created, subjectItself);

    expect(rows[0]!.total.equals(rows[1]!.total)).toBe(true);
  });

  it.each([new Date(), new Map(), new Set(), Buffer.from('MUG-01'), /MUG/])('gives %o as it is, which reads itself through slots a view does not have', (held) => {
    expect(observed([{ held }], created, subjectItself)[0]!.held).toBe(held);
  });

  it('keeps should out of the keys of the data', () => {
    const orders = view();

    expect('should' in orders).toBe(false);
    expect('should' in orders[0]!).toBe(false);
    expect(Object.keys(orders[0]!)).toEqual(Object.keys(DATA[0]!));
  });
});

describe('what is read whole, neither an array nor a plain object', () => {
  it.each([new Map(), new Date(), Buffer.from('MUG-01')])('is given as it is: %o', (read) => {
    expect(observed(read, created, subjectItself)).toBe(read);
  });
});

describe('a selection among what was observed', () => {
  it.each<[string, (orders: Selecting<Order>) => Order[], string, string[]]>([
    ['filter', (orders) => orders.filter((order) => order.status === 'PAID'), '.filter(…)', ['o-1', 'o-2']],
    ['slice', (orders) => orders.slice(1), '.slice(…)', ['o-2', 'o-3']],
    ['toSorted', (orders) => orders.toSorted((first, second) => first.quantity - second.quantity), '.toSorted(…)', ['o-2', 'o-3', 'o-1']],
    ['toReversed', (orders) => orders.toReversed(), '.toReversed(…)', ['o-3', 'o-2', 'o-1']],
    ['where', (orders) => orders.where({ sku: 'MUG-01' }), ".where({ sku: 'MUG-01' })", ['o-1', 'o-3']],
  ])('by %s is still what was observed', (_method, select, step, kept) => {
    const selected = select(view());

    expect(selected.map((order) => order.id)).toEqual(kept);
    expect(told(selected)).toBe(`the orders created, ${step}`);
    expect(natureOf(selected)).toBe('selection');
    expect(Array.isArray(selected)).toBe(true);
    expect(dataOf(selected).every((order) => DATA.includes(order))).toBe(true);
  });

  it('by where compares as contain does: partial objects at any depth, whole arrays in any order', () => {
    const orders = view();

    expect(orders.where({ lines: [{ sku: 'BULB-01' }, { price: 40 }] })).toEqual([DATA[1]]);
    expect(orders.where({ status: 'PAID', quantity: 1 })).toEqual([DATA[1]]);
    expect(orders.where({ sku: 'TEAPOT-07' })).toEqual([]);
  });

  it('leaves each element at its place in what was observed, whichever is read first', () => {
    const orders = view();

    expect(told(orders.where({ status: 'CANCELLED' })[0])).toBe('the orders created, [2]');
    expect(orders.where({ status: 'CANCELLED' })[0]).toBe(orders[2]);
  });

  it('by where names a criterion that is no JSON', () => {
    const rows = observed([{ sku: 'MUG-01', stock: 12n }], created, subjectItself) as Selecting<{ sku: string; stock: bigint }>;

    expect(told(rows.where({ stock: 12n, sku: undefined }))).toBe('the orders created, .where({ stock: 12n, sku: undefined })');
    expect(rows.where({ stock: 12n })).toHaveLength(1);
  });

  it('by where names its criterion without the secrets it holds', () => {
    const accounts = observed([{ login: 'alice', password: 's3cret' }], created, subjectItself) as Selecting<{ login: string; password: string }>;

    expect(told(accounts.where({ login: 'alice', password: 's3cret' }))).toBe("the orders created, .where({ login: 'alice', password: '<redacted>' })");
  });

  it('of a selection is a selection, and names both steps', () => {
    const selected = view().where({ status: 'PAID' }).slice(0, 1);

    expect(told(selected)).toBe("the orders created, .where({ status: 'PAID' }).slice(…)");
    expect(natureOf(selected)).toBe('selection');
  });

  it('joined with another selection of the same reading is a selection', () => {
    const orders = view();
    const joined = orders.where({ status: 'CANCELLED' }).concat(orders.slice(0, 1), orders[1]!);

    expect(joined.map((order) => order.id)).toEqual(['o-3', 'o-1', 'o-2']);
    expect(natureOf(joined)).toBe('selection');
  });
});

describe('a selection the author gathered in an array of his own', () => {
  it('is joined as a selection', () => {
    const orders = view();

    expect(natureOf(orders.slice(0, 1).concat([orders[1]!, orders[2]!]))).toBe('selection');
  });
});

describe('a computation from what was observed', () => {
  it.each<[string, (orders: Selecting<Order>) => unknown[]]>([
    ['map', (orders) => orders.map((order) => order.quantity * 2)],
    ['flatMap', (orders) => orders.flatMap((order) => order.lines)],
  ])('by %s is derived from it', (_method, compute) => {
    expect(natureOf(compute(view()))).toBe('derived');
  });

  it('stays derived through whatever selects among it', () => {
    const totals = view()
      .map((order) => ({ id: order.id, total: order.lines.reduce((sum, line) => sum + line.price, 0) }))
      .filter((order) => order.total > 0);

    expect(dataOf(totals)).toEqual([
      { id: 'o-1', total: 12 },
      { id: 'o-2', total: 43 },
    ]);
    expect(told(totals)).toBe('the orders created, .map(…).filter(…)');
    expect(natureOf(totals)).toBe('derived');
    expect(natureOf(totals[0])).toBe('derived');
  });

  it('leaves an observed part it carries what it is: the part, at its place in the reading', () => {
    const orders = view();
    const carried = orders.map((order) => ({ id: order.id, lines: order.lines }));

    expect(orders.map((order) => order.lines)[1]).toBe(orders[1]!.lines);
    expect(carried[1]!.lines).toBe(orders[1]!.lines);
    expect(natureOf(carried[1]!.lines)).toBe('selection');
  });
});

describe('what was observed, joined with what was not', () => {
  it('is a mix when the other values were written by the test', () => {
    const mixed = view().concat([{ ...DATA[0]!, sku: 'TEAPOT-07' }]);

    expect(mixed).toHaveLength(4);
    expect(natureOf(mixed)).toBe('mixed');
    expect(natureOf(mixed.filter((order) => order.sku === 'TEAPOT-07'))).toBe('mixed');
  });

  it('is a mix when the other values were observed by another Then, or at another attempt', () => {
    const cancelled = view(DATA, readingOf('the orders cancelled'));
    const earlier = view(DATA, readingOf('the orders created'));

    expect(natureOf(view().concat(cancelled))).toBe('mixed');
    expect(natureOf(view().concat(earlier.slice(0, 1)))).toBe('mixed');
  });

  it('is a mix when a scalar is joined, which carries no trace of where it comes from', () => {
    const skus = observed(['MUG-01', 'LAMP-03'], created, subjectItself);

    expect(natureOf(skus.concat('TEAPOT-07'))).toBe('mixed');
  });

  it('is derived when a computation is joined to a selection', () => {
    const orders = view();

    expect(natureOf(orders.slice(0, 1).concat(orders.map((order) => ({ ...order }))))).toBe('derived');
  });
});

describe('what was observed, written', () => {
  it('is refused, naming the part written', () => {
    const orders = view();

    expect(() => orders.push(DATA[0]!)).toThrow('Cannot write to the orders created. What was observed in a Then is read-only.');
    expect(() => (orders[1]!.status = 'SHIPPED')).toThrow('Cannot write to the orders created, [1].');
    expect(() => orders.where({ status: 'PAID' }).sort()).toThrow("Cannot write to the orders created, .where({ status: 'PAID' }).");
  });
});
