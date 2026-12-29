import assert from 'node:assert/strict';
import { REDACTED } from '@semantic-cucumber/system/internal';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { observed } from '../../../src/runtime/observed-values/observed';
import { readingOf } from '../../../src/runtime/observed-values/provenance';
import { dataOf } from '../../../src/runtime/observed-values/read-only-view';
import { verifyingAttempt, type Check } from '../../../src/runtime/observed-values/verification';
import { handedOver, vocabularyOf, type CollectionVocabulary, type ObjectVocabulary, type ValueVocabulary } from '../../../src/runtime/observed-values/vocabulary';
import { ValueIs } from '../../../src/vocabulary/expected-values/value-is';
import { instantNamed } from '../../../src/vocabulary/time/instant-text';
import { now } from '../../../src/vocabulary/time/now';
import { scenarioTimeline } from '../../../src/vocabulary/time/scenario-timeline';
import { someOrders, type Order } from './orders';

type Collection<T> = T[] & {
  readonly should: CollectionVocabulary<T>;
  where(expected: unknown): Collection<T>;
  toSorted(compare: (first: T, second: T) => number): Collection<T>;
};
type Row<T> = T & { readonly should: ObjectVocabulary };

const DATA = someOrders();
const [mugs, lamp, cancelled] = DATA as [Order, Order, Order];

async function verifying(verify: (orders: Collection<Order>) => unknown): Promise<readonly Check[]> {
  const reading = readingOf('the orders created');
  const { checks } = await verifyingAttempt(reading, () => verify(observed(DATA, reading, vocabularyOf) as Collection<Order>));
  return checks;
}

const kept = (checks: readonly Check[]): unknown => checks.map(({ kind, evidence }) => ({ kind, evidence }));
const row = (orders: Collection<Order>, index: number): Row<Order> => orders[index] as Row<Order>;

describe('should.contain on a collection', () => {
  it('passes when one element carries the expected values, and keeps the elements that do', async () => {
    const checks = await verifying((orders) => orders.should.contain({ sku: 'MUG-01', lines: [] }));

    expect(kept(checks)).toEqual([{ kind: 'contain', evidence: [cancelled] }]);
    expect((checks[0]!.evidence as unknown[])[0]).toBe(cancelled);
  });

  it('takes a list, each element of which has an observed element of its own', async () => {
    const checks = await verifying((orders) => orders.should.contain([{ sku: 'MUG-01' }, { sku: 'MUG-01' }]));

    expect(kept(checks)).toEqual([{ kind: 'contain', evidence: [mugs, cancelled] }]);
    await expect(verifying((orders) => orders.should.contain([{ sku: 'LAMP-03' }, { sku: 'LAMP-03' }]))).rejects.toThrow('each already paired with another expected one');
  });

  it('fails by naming the check, what it was made on, then what differs', async () => {
    await expect(verifying((orders) => orders.where({ status: 'PAID' }).should.contain({ sku: 'MUG-01', quantity: 1 }))).rejects.toThrow(
      'should.contain failed on the orders created, .where({ status: \'PAID\' }). No element matches { sku: "MUG-01", quantity: 1 }; the closest one differs on — quantity: expected 1 ≠ observed 2.',
    );
  });
});

describe('should.containExactly', () => {
  it('passes on the expected elements in any order, and keeps them all', async () => {
    const checks = await verifying((orders) => orders.should.containExactly([{ id: 'o-3' }, { id: 'o-1' }, { id: 'o-2' }]));

    expect(kept(checks)).toEqual([{ kind: 'containExactly', evidence: DATA }]);
  });

  it('fails on an element in excess', async () => {
    await expect(verifying((orders) => orders.should.containExactly([{ id: 'o-1' }, { id: 'o-2' }]))).rejects.toThrow(
      /^should\.containExactly failed on the orders created\. Expected exactly 2 element\(s\), observed 3 — unexpected: /,
    );
  });
  it('refuses an expected value that is no list', async () => {
    await expect(verifying((orders) => orders.should.containExactly({ id: 'o-1' } as never))).rejects.toThrow(
      'should.containExactly failed on the orders created. The expected value is no list. Give an array or the DataTable of the step.',
    );
  });
});

describe('should.containExactlyInOrder', () => {
  it('passes on the expected elements in their order', async () => {
    const checks = await verifying((orders) => orders.should.containExactlyInOrder([{ id: 'o-1' }, { id: 'o-2' }, { id: 'o-3' }]));

    expect(kept(checks)).toEqual([{ kind: 'containExactlyInOrder', evidence: DATA }]);
  });

  it('fails on the same elements in another order, naming the first place that differs', async () => {
    await expect(verifying((orders) => orders.should.containExactlyInOrder([{ id: 'o-1' }, { id: 'o-3' }, { id: 'o-2' }]))).rejects.toThrow(
      'should.containExactlyInOrder failed on the orders created. The expected elements were all observed, in another order. The element at position 2 differs — id: expected "o-3" ≠ observed "o-2".',
    );
  });

  it('fails as containExactly does when an element is missing', async () => {
    await expect(verifying((orders) => orders.should.containExactlyInOrder([{ id: 'o-1' }, { id: 'o-2' }, { id: 'o-9' }]))).rejects.toThrow(
      /Expected exactly 3 element\(s\), observed 3 — missing: /,
    );
  });

  it('follows the order of a selection sorted by the author', async () => {
    const checks = await verifying((orders) => orders.toSorted((first, second) => first.quantity - second.quantity).should.containExactlyInOrder([{ id: 'o-2' }, { id: 'o-3' }, { id: 'o-1' }]));

    expect(checks).toHaveLength(1);
  });
});

describe('should.allMatch', () => {
  it('passes when every element carries the expected values', async () => {
    const checks = await verifying((orders) => orders.where({ status: 'PAID' }).should.allMatch({ status: 'PAID' }));

    expect(kept(checks)).toEqual([{ kind: 'allMatch', evidence: [mugs, lamp] }]);
  });

  it('fails on the first element that does not, and on an empty collection', async () => {
    await expect(verifying((orders) => orders.should.allMatch({ status: 'PAID' }))).rejects.toThrow('but 1 of 3 do(es) not');
    await expect(verifying((orders) => orders.where({ sku: 'TEAPOT-07' }).should.allMatch({ status: 'PAID' }))).rejects.toThrow('but no element was observed');
  });
});

describe('should.haveCount and should.haveAtLeast', () => {
  it('pass on the number of elements, and keep those where selected, a count of the whole reading pointing at none', async () => {
    const checks = await verifying((orders) => {
      orders.where({ sku: 'MUG-01' }).should.haveCount(2);
      orders.should.haveAtLeast(3);
    });

    expect(kept(checks)).toEqual([
      { kind: 'haveCount', evidence: [mugs, cancelled] },
      { kind: 'haveAtLeast', evidence: undefined },
    ]);
  });

  it('keep nothing for a count of what filter or slice kept, which only where says by values', async () => {
    const checks = await verifying((orders) => (orders.slice(0, 2) as Collection<Order>).should.haveCount(2));

    expect(kept(checks)).toEqual([{ kind: 'haveCount', evidence: undefined }]);
  });

  it('fail by showing what was observed', async () => {
    await expect(verifying((orders) => orders.should.haveCount(2))).rejects.toThrow(/^should\.haveCount failed on the orders created\. Expected 2 element\(s\), observed 3: \[/);
    await expect(verifying((orders) => orders.should.haveAtLeast(4))).rejects.toThrow(/Expected at least 4 element\(s\), observed 3: \[/);
  });

  it('fail after where by naming what the closest element left out lacks', async () => {
    await expect(verifying((orders) => orders.where({ sku: 'LAMP-03', status: 'PAID' }).should.haveCount(2))).rejects.toThrow(
      /Expected 2 element\(s\) where \{ sku: "LAMP-03", status: "PAID" \}, observed 1: \[.*\]\. Left out of the 3 observed, the closest differs on — sku: expected "LAMP-03" ≠ observed "MUG-01"\.$/s,
    );
  });

  it('fail after where by showing what was observed when nothing was kept', async () => {
    await expect(verifying((orders) => orders.where({ sku: 'TEAPOT-07' }).should.haveAtLeast(1))).rejects.toThrow(
      /Expected at least 1 element\(s\) where \{ sku: "TEAPOT-07" \}, none matches among the 3 observed: \[/,
    );
  });

  it('fail the same way whatever the order of two where', async () => {
    const leftOut = (verify: (orders: Collection<Order>) => unknown): Promise<string> =>
      verifying(verify).then(
        () => 'passed',
        (failure: Error) => failure.message.slice(failure.message.indexOf('Left out')),
      );

    const skuFirst = await leftOut((orders) => orders.where({ sku: 'LAMP-03' }).where({ status: 'PAID' }).should.haveCount(2));
    const statusFirst = await leftOut((orders) => orders.where({ status: 'PAID' }).where({ sku: 'LAMP-03' }).should.haveCount(2));

    expect(skuFirst).toBe('Left out of the 3 observed, the closest differs on — sku: expected "LAMP-03" ≠ observed "MUG-01".');
    expect(statusFirst).toBe(skuFirst);
  });

  it('forget what where left out once the selection is narrowed again', async () => {
    await expect(verifying((orders) => (orders.where({ status: 'PAID' }).slice(0, 1) as Collection<Order>).should.haveCount(2))).rejects.toThrow(/Expected 2 element\(s\), observed 1: \[.*\]\.$/s);
  });

  it('say after where that nothing was left out when every element was kept', async () => {
    await expect(verifying((orders) => orders.where({}).should.haveCount(4))).rejects.toThrow(/observed 3: \[.*\]\.$/s);
  });
});

describe('should.beEmpty', () => {
  it('passes on no element, as haveCount(0) does, and keeps none', async () => {
    const checks = await verifying((orders) => orders.where({ sku: 'TEAPOT-07' }).should.beEmpty());

    expect(kept(checks)).toEqual([{ kind: 'beEmpty', evidence: undefined }]);
    expect(kept(await verifying((orders) => orders.where({ sku: 'TEAPOT-07' }).should.haveCount(0)))).toEqual([{ kind: 'haveCount', evidence: undefined }]);
  });

  it('fails by showing the elements', async () => {
    await expect(verifying((orders) => orders.should.beEmpty())).rejects.toThrow('Expected an empty collection, but it holds 3 element(s)');
  });
});

describe('should.match on one object', () => {
  it('passes when it carries the expected values, and keeps it', async () => {
    const checks = await verifying((orders) => {
      row(orders, 1).should.match({ sku: 'LAMP-03', lines: [{ sku: 'BULB-01' }, { sku: 'LAMP-03' }] });
      (row(orders, 1).lines[0] as Row<Order['lines'][number]>).should.match({ price: 40 });
    });

    expect(kept(checks)).toEqual([
      { kind: 'match', evidence: [lamp] },
      { kind: 'match', evidence: [lamp.lines[0]] },
    ]);
  });

  it('fails by naming its place and the fields that differ', async () => {
    await expect(verifying((orders) => row(orders, 2).should.match({ status: 'PAID', sku: 'MUG-01' }))).rejects.toThrow(
      'should.match failed on the orders created, [2]. It differs on — status: expected "PAID" ≠ observed "CANCELLED".',
    );
  });

  it('refuses an expected value that is no object, one object being compared with one expected object', async () => {
    await expect(verifying((orders) => row(orders, 2).should.match([{ status: 'PAID' }] as never))).rejects.toThrow(
      'should.match failed on the orders created, [2]. The expected value is a list, and one object is compared with one expected object.',
    );
    await expect(verifying((orders) => row(orders, 2).should.match('PAID' as never))).rejects.toThrow(
      'should.match failed on the orders created, [2]. The expected value is no plain object, and one object is compared with one expected object.',
    );
  });
});

describe('should.equal on one object', () => {
  const line = (orders: Collection<Order>, index: number): Row<Order['lines'][number]> => row(orders, 1).lines[index] as Row<Order['lines'][number]>;

  it('passes when it carries every expected field and no other, and keeps it', async () => {
    const checks = await verifying((orders) => line(orders, 0).should.equal({ sku: 'LAMP-03', price: 40 }));

    expect(kept(checks)).toEqual([{ kind: 'equal', evidence: [lamp.lines[0]] }]);
  });

  it('compares a nested list whole and in any order, as every check does, each of its elements with no other field', async () => {
    const whole = { id: 'o-2', sku: 'LAMP-03', quantity: 1, status: 'PAID', placedAt: new Date('2026-03-02T10:00:00Z') };

    await expect(verifying((orders) => row(orders, 1).should.equal({ ...whole, lines: [{ sku: 'BULB-01', price: 3 }, { sku: 'LAMP-03', price: 40 }] }))).resolves.toHaveLength(1);
    await expect(verifying((orders) => row(orders, 1).should.equal({ ...whole, lines: [{ sku: 'BULB-01' }, { sku: 'LAMP-03', price: 40 }] } as never))).rejects.toThrow(
      'It differs on — lines: expected [{"sku":"BULB-01"},{"sku":"LAMP-03","price":40}] ≠ observed [{"sku":"LAMP-03","price":40},{"sku":"BULB-01","price":3}].',
    );
  });

  it('fails by naming the field that differs and the field that was not expected', async () => {
    await expect(verifying((orders) => line(orders, 0).should.equal({ sku: 'LAMP-03', price: 45 }))).rejects.toThrow(
      'should.equal failed on the orders created, [1].lines[0]. It differs on — price: expected 45 ≠ observed 40.',
    );
    await expect(verifying((orders) => line(orders, 0).should.equal({ sku: 'LAMP-03' } as never))).rejects.toThrow('It differs on — price: expected (absent) ≠ observed 40.');
  });

  it('reads a field expected undefined as a field that is absent', async () => {
    await expect(verifying((orders) => line(orders, 0).should.equal({ sku: 'LAMP-03', price: 40, discount: undefined } as never))).resolves.toHaveLength(1);
  });

  it('reads the fields of an instance of a class as match does, the instance being held as it is', async () => {
    class Money {
      constructor(readonly amount: number) {}
    }
    const reading = readingOf('the product read');
    const product = { sku: 'MUG-01', price: new Money(12) };
    const verify = (expected: object) => verifyingAttempt(reading, () => (observed(product, reading, vocabularyOf) as Row<typeof product>).should.equal(expected as never));

    await expect(verify({ sku: 'MUG-01', price: { amount: 12 } })).resolves.toMatchObject({ checks: [{ kind: 'equal' }] });
    await expect(verify({ sku: 'MUG-01', price: { amount: 15 } })).rejects.toThrow('It differs on — price.amount: expected 15 ≠ observed 12.');
  });

  it('refuses an expected value that is no object', async () => {
    await expect(verifying((orders) => line(orders, 0).should.equal([{ sku: 'LAMP-03', price: 40 }] as never))).rejects.toThrow(
      'The expected value is a list, and one object is compared with one expected object.',
    );
  });
});

describe('an expression expected where a text was read', () => {
  const ids = (orders: Collection<Order>): Collection<string> => orders.map((order) => order.id) as Collection<string>;

  it('is matched by the text, in every check that compares as contain does', async () => {
    const checks = await verifying((orders) => {
      row(orders, 1).should.match({ sku: /^LAMP-/, lines: [{ sku: /^BULB/ }, { sku: /^LAMP/ }] });
      orders.should.contain({ id: /^o-3$/ });
      orders.should.allMatch({ id: /^o-\d$/ });
      orders.where({ sku: /^MUG-/ }).should.haveCount(2);
      orders.should.containExactly([{ sku: /LAMP/ }, { sku: /MUG/ }, { sku: /MUG/ }]);
      ids(orders).should.contain(/-2$/);
    });

    expect(checks).toHaveLength(6);
  });

  it('gives the same verdict each time it is compared, whatever its flags', async () => {
    const everywhere = /MUG/g;

    await expect(verifying((orders) => orders.should.allMatch({ id: /O-/i }))).resolves.toHaveLength(1);
    await expect(
      verifying((orders) => {
        orders.where({ sku: everywhere }).should.haveCount(2);
        orders.where({ sku: everywhere }).should.haveCount(2);
      }),
    ).resolves.toHaveLength(2);
  });

  it('leaves the expression of the author where it was reading from', async () => {
    const everywhere = /MUG/g;
    everywhere.lastIndex = 2;

    await verifying((orders) => orders.should.contain({ sku: everywhere }));

    expect(everywhere.lastIndex).toBe(2);
  });

  it('is matched by a text only, a number being read without conversion', async () => {
    await expect(verifying((orders) => row(orders, 0).should.match({ quantity: /2/ } as never))).rejects.toThrow('It differs on — quantity: expected /2/ ≠ observed 2.');
    await expect(verifying((orders) => row(orders, 0).should.match({ carrier: /./ } as never))).rejects.toThrow('It differs on — carrier: expected /./ ≠ observed (absent).');
  });

  it('is written as an expression in the failure, wherever it stands in the expected value', async () => {
    await expect(verifying((orders) => row(orders, 1).should.match({ sku: /^MUG-/ }))).rejects.toThrow('It differs on — sku: expected /^MUG-/ ≠ observed "LAMP-03".');
    await expect(verifying((orders) => orders.should.allMatch({ lines: [{ sku: /^MUG-\d+$/ }] }))).rejects.toThrow(String.raw`Expected every element to carry {"lines":[{"sku":/^MUG-\d+$/}]}`);
    await expect(verifying((orders) => ids(orders).should.contain(/^x-/))).rejects.toThrow('No observed element matches /^x-/; observed:');
    await expect(verifying((orders) => ids(orders).where(/^x-/).should.haveCount(1))).rejects.toThrow('Expected 1 element(s) where /^x-/, none matches');
  });

  it('leaves a text that was read as it is in the failure, whatever it holds', async () => {
    const marked = '\uE000expression0';
    const reading = readingOf('the products read');
    const verify = verifyingAttempt(reading, () => (observed([{ sku: marked }], reading, vocabularyOf) as Collection<{ sku: string }>).should.beEmpty());

    await expect(verify).rejects.toThrow(`{"sku":"${marked}"}`);
  });

  it('is refused by equal, which compares whole values', async () => {
    await expect(verifying((orders) => (row(orders, 1).lines[0] as Row<Order['lines'][number]>).should.equal({ sku: /^LAMP/, price: 40 } as never))).rejects.toThrow(
      'should.equal failed on the orders created, [1].lines[0]. The expected value gives an expression for sku, and equal compares whole values. Use match.',
    );
    await expect(verifying((orders) => row(orders, 1).should.equal({ id: 'o-2', lines: [{ sku: 'LAMP-03' }, { sku: /^BULB/ }] } as never))).rejects.toThrow(
      'The expected value gives an expression for lines[1].sku, and equal compares whole values. Use match.',
    );
  });
});

describe('a check of the other nature', () => {
  const asList = (should: unknown): CollectionVocabulary => should as CollectionVocabulary;
  const asObject = (should: unknown): ObjectVocabulary => should as ObjectVocabulary;

  it('fails on one object by saying what was read, and names the check that verifies it', async () => {
    await expect(verifying((orders) => asList(row(orders, 2).should).contain({ status: 'CANCELLED' }))).rejects.toThrow(
      'should.contain failed on the orders created, [2]. One object was read there, and contain verifies a list. On one object, use match.',
    );
    await expect(verifying((orders) => asList(row(orders, 2).should).allMatch({ status: 'CANCELLED' }))).rejects.toThrow('and allMatch verifies a list. On one object, use match.');
    await expect(verifying((orders) => asList(row(orders, 2).should).haveCount(1))).rejects.toThrow(
      'should.haveCount failed on the orders created, [2]. One object was read there, and haveCount verifies a list.',
    );
  });

  it('fails on a list in the same way', async () => {
    await expect(verifying((orders) => asObject(orders.should).match({ status: 'PAID' }))).rejects.toThrow(
      'should.match failed on the orders created. A list was read there, and match verifies one object. On a list, use contain.',
    );
    await expect(verifying((orders) => asObject(orders.should).equal({ status: 'PAID' }))).rejects.toThrow('and equal verifies one object. On a list, use containExactly.');
  });
});

describe('should.satisfy', () => {
  it('passes when the function throws nothing, and keeps no element since it cannot tell which ones count', async () => {
    const checks = await verifying((orders) =>
      orders.should.satisfy((rows) => {
        for (const order of rows as Order[]) assert.ok(order.quantity > 0);
      }),
    );

    expect(kept(checks)).toEqual([{ kind: 'satisfy', evidence: undefined }]);
  });

  it('hands what was observed, read-only, to the function', async () => {
    await expect(verifying((orders) => orders.should.satisfy((rows) => void (rows as Order[]).pop()))).rejects.toThrow('Cannot write to the orders created.');
    await verifying((orders) => row(orders, 0).should.satisfy((order) => assert.equal(dataOf(order), mugs)));
  });

  it('fails as the function does, with the difference the assertion of the author found', async () => {
    const failure: unknown = await verifying((orders) => orders.should.satisfy((rows) => assert.equal(rows.length, 2))).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(assert.AssertionError);
    expect(failure).toMatchObject({ actual: 3, expected: 2 });
    expect((failure as Error).message).toMatch(/^should\.satisfy failed on the orders created\. /);
  });

  it('refuses a function that waits, since a check is made at once', async () => {
    await expect(verifying((orders) => orders.should.satisfy((async () => undefined) as never))).rejects.toThrow(
      'should.satisfy failed on the orders created. The function returned a promise, and a check is made at once. Wait in the callback of the step, then verify.',
    );
  });

  it('refuses a function that returns its verdict, which would pass for a success when false', async () => {
    await expect(verifying((orders) => orders.should.satisfy(((rows: Order[]) => rows.length === 2) as never))).rejects.toThrow(
      'should.satisfy failed on the orders created. The function returned false, and a check fails by throwing. Use an assertion inside it, the assert of Node for instance.',
    );
  });
});

describe('a check on what was computed', () => {
  it('is made, its provenance says it is derived, and it points at no element observed', async () => {
    const checks = await verifying((orders) => (orders.map((order) => ({ id: order.id, lines: order.lines.length })) as Collection<unknown>).should.contain({ id: 'o-2', lines: 2 }));

    expect(checks[0]!.provenance.nature).toBe('derived');
    expect(checks[0]!.evidence).toBeUndefined();
  });
});

describe('an expected value read from the DataTable of the step', () => {
  const table = (rows: Record<string, string>[]) => ({ hashes: () => rows });

  it('is a list for contain, containExactly and containExactlyInOrder, each cell compared as a cell', async () => {
    const checks = await verifying((orders) => {
      orders.should.contain(table([{ sku: 'LAMP-03', quantity: '1' }]));
      orders.should.containExactly(table([{ id: 'o-2' }, { id: 'o-1' }, { id: 'o-3' }]));
      orders.should.containExactlyInOrder(table([{ id: 'o-1' }, { id: 'o-2' }, { id: 'o-3' }]));
    });

    expect(kept(checks)).toEqual([
      { kind: 'contain', evidence: [lamp] },
      { kind: 'containExactly', evidence: DATA },
      { kind: 'containExactlyInOrder', evidence: DATA },
    ]);
  });
});

describe('a check that would verify nothing', () => {
  it('is refused for contain with an empty list', async () => {
    await expect(verifying((orders) => orders.should.contain([]))).rejects.toThrow(
      'should.contain failed on the orders created. The expected list is empty, so nothing would be verified. To verify that nothing was observed, use beEmpty.',
    );
  });

  it('is refused for haveAtLeast below one', async () => {
    await expect(verifying((orders) => orders.should.haveAtLeast(0))).rejects.toThrow(
      'should.haveAtLeast failed on the orders created. At least 0 element(s) is true of any collection, so nothing would be verified.',
    );
  });
});

describe('should.containExactlyInOrder on values that have no field', () => {
  it('fails by showing the value expected and the one observed at the first place that differs', async () => {
    const reading = readingOf('the skus listed');
    const skus = observed(['MUG-01', 'LAMP-03', 'BULB-01'], reading, vocabularyOf) as unknown as Collection<string>;

    await expect(verifyingAttempt(reading, () => skus.should.containExactlyInOrder(['MUG-01', 'BULB-01', 'LAMP-03']))).rejects.toThrow(
      'The element at position 2 differs — expected "BULB-01" ≠ observed "LAMP-03".',
    );
  });
});

describe('a count that is wrong after a where that names no field', () => {
  it('shows the criterion as it is, and says nothing of what was left out', async () => {
    const reading = readingOf('the skus listed');
    const skus = observed(['MUG-01', 'LAMP-03'], reading, vocabularyOf) as unknown as Collection<string>;

    await expect(verifyingAttempt(reading, () => skus.where('MUG-01').should.haveCount(2))).rejects.toThrow(/Expected 2 element\(s\) where "MUG-01", observed 1: \["MUG-01"\]\.$/);
  });

  it('shows a number too large for JSON', async () => {
    const reading = readingOf('the stock');
    const stock = observed([{ sku: 'MUG-01', units: 12n }], reading, vocabularyOf) as unknown as Collection<{ sku: string; units: bigint }>;

    await expect(verifyingAttempt(reading, () => stock.should.haveCount(2))).rejects.toThrow('Expected 2 element(s), observed 1: [{"sku":"MUG-01","units":"12n"}].');
  });
});

describe('a constraint of ValueIs expected in place of a value', () => {
  const scenarioNow = new Date('2026-03-03T10:00:00.000Z');
  const reading = readingOf('the value read');
  const read = (value: unknown): { should: ValueVocabulary } => handedOver(value, reading) as { should: ValueVocabulary };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(scenarioNow);
    scenarioTimeline.stepStarts({}, false);
  });
  afterEach(() => vi.useRealTimers());

  it('is met in every check that compares as contain does, and by a value read alone', async () => {
    const checks = await verifying((orders) => {
      row(orders, 1).should.match({ id: ValueIs.present(), quantity: ValueIs.atLeast(1), lines: [{ price: ValueIs.greaterThan(30) }, { price: ValueIs.lessThan(5) }] });
      orders.should.contain({ status: ValueIs.oneOf('CANCELLED', 'REFUNDED') });
      orders.should.allMatch({ placedAt: ValueIs.after(new Date('2026-03-01T00:00:00.000Z')) });
      orders.where({ quantity: ValueIs.greaterThan(1) }).should.haveCount(1);
      orders.should.containExactly([{ quantity: ValueIs.atMost(1) }, { quantity: 2 }, { quantity: ValueIs.atMost(1) }]);
    });

    expect(checks).toHaveLength(5);
    await expect(verifyingAttempt(reading, () => read(3).should.match(ValueIs.greaterThan(2)))).resolves.toBeDefined();
  });

  it('is refused by equal, at the root or nested, which compares whole values', async () => {
    await expect(verifying((orders) => (row(orders, 1).lines[0] as Row<Order['lines'][number]>).should.equal({ sku: 'LAMP-03', price: ValueIs.greaterThan(30) } as never))).rejects.toThrow(
      'The expected value gives a constraint for price, and equal compares whole values. Use match.',
    );
    await expect(verifyingAttempt(reading, () => read(3).should.equal(ValueIs.greaterThan(2) as never))).rejects.toThrow('The expected value is a constraint, and equal compares whole values. Use match.');
  });

  it('is written as the author wrote it in the failure, wherever it stands in the expected value', async () => {
    await expect(verifying((orders) => row(orders, 0).should.match({ quantity: ValueIs.greaterThan(3) }))).rejects.toThrow('It differs on — quantity: expected ValueIs.greaterThan(3) ≠ observed 2.');
    await expect(verifying((orders) => orders.should.allMatch({ lines: [{ price: ValueIs.atLeast(10) }] }))).rejects.toThrow('Expected every element to carry {"lines":[{"price":ValueIs.atLeast(10)}]}');
    await expect(verifying((orders) => (orders.map((order) => order.id) as Collection<string>).should.contain(ValueIs.oneOf('o-8', 'o-9')))).rejects.toThrow('No observed element matches ValueIs.oneOf("o-8", "o-9")');
    await expect(verifyingAttempt(reading, () => read(1).should.match(ValueIs.greaterThan(2)))).rejects.toThrow('Expected a value ValueIs.greaterThan(2), read 1.');
  });

  it('says how long the list read is when its length is what differs', async () => {
    await expect(verifying((orders) => row(orders, 1).should.match({ lines: ValueIs.ofLength(3) }))).rejects.toThrow(
      'It differs on — lines: expected ValueIs.ofLength(3) ≠ observed a list of 2: [{',
    );
  });

  it('is shown under a sensitive name when it holds no value the author wrote, wherever it stands, and masked when it does', async () => {
    const accounts = readingOf('the accounts read');
    const read = observed([{ login: 'ada', password: 'hunter2' }], accounts, vocabularyOf) as Collection<{ login: string; password: string }>;
    const first = read[0] as Row<{ login: string; password: string }>;

    await expect(verifyingAttempt(accounts, () => first.should.match({ password: ValueIs.oneOf('swordfish') }))).rejects.toThrow(`It differs on — password: expected ${REDACTED} ≠ observed ${REDACTED}.`);
    await expect(verifyingAttempt(accounts, () => read.should.allMatch({ password: ValueIs.oneOf('swordfish') }))).rejects.not.toThrow('swordfish');
    await expect(verifyingAttempt(accounts, () => read.should.allMatch({ login: 'grace', password: ValueIs.present() }))).rejects.toThrow('Expected every element to carry {"login":"grace","password":ValueIs.present()}');
  });

  it('tells an absent field from a field read null, in contain as in where', async () => {
    const accounts = readingOf('the accounts read');
    const read = observed([{ login: 'ada', closedAt: null }, { login: 'grace' }], accounts, vocabularyOf) as Collection<{ login: string; closedAt?: string | null }>;

    await expect(verifyingAttempt(accounts, () => read.where({ closedAt: ValueIs.absent() }).should.containExactly([{ login: 'grace' }]))).resolves.toBeDefined();
    await expect(verifyingAttempt(accounts, () => read.where({ closedAt: ValueIs.null() }).should.containExactly([{ login: 'ada' }]))).resolves.toBeDefined();
    await expect(verifyingAttempt(accounts, () => read.should.allMatch({ closedAt: ValueIs.absent() }))).rejects.toThrow('ValueIs.absent()');
  });

  it('is refused by equal when it says absent or null, which equal reads written as undefined or null', async () => {
    await expect(verifying((orders) => row(orders, 1).should.equal({ ...lamp, status: ValueIs.null() } as never))).rejects.toThrow(
      'The expected value gives a constraint for status, and equal compares whole values. Use match.',
    );
  });

  it('says why a date read without its zone cannot be compared to a date the author wrote', async () => {
    const orders = readingOf('the orders read');
    const read = observed([{ id: 'o-2', placedAt: '2026-03-02 10:00:00' }], orders, vocabularyOf) as Collection<{ id: string; placedAt: string }>;

    await expect(verifyingAttempt(orders, () => read.should.contain({ id: 'o-2', placedAt: ValueIs.after(new Date('2026-03-01T00:00:00.000Z')) }))).rejects.toThrow(
      'placedAt: "2026-03-02 10:00:00" has no time zone, so its instant is unknown and cannot be compared to "ValueIs.after(2026-03-01T00:00:00.000Z)".',
    );
    await expect(verifyingAttempt(orders, () => read.should.contain({ id: 'o-2', placedAt: ValueIs.between(new Date('2026-03-01T00:00:00.000Z'), new Date('2026-03-31T00:00:00.000Z')) }))).rejects.toThrow(
      'placedAt: "2026-03-02 10:00:00" has no time zone, so its instant is unknown and cannot be compared to "ValueIs.between(2026-03-01T00:00:00.000Z, 2026-03-31T00:00:00.000Z)".',
    );
  });
});

describe('an instant of the scenario expected where a date was read', () => {
  // The scenario's now: o-2 was placed a day before it, o-1 an hour earlier, o-3 two hours before it.
  const scenarioNow = new Date('2026-03-03T10:00:00.000Z');
  const named = (text: string) => instantNamed(text, scenarioNow)!;
  const reading = readingOf('the date read');
  const dateRead = (date: unknown): { should: ValueVocabulary } => handedOver(date, reading) as { should: ValueVocabulary };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(scenarioNow);
    scenarioTimeline.stepStarts({}, false);
  });
  afterEach(() => vi.useRealTimers());

  it('is met within a second by the date read, in every check that compares as contain does', async () => {
    const checks = await verifying((orders) => {
      row(orders, 1).should.match({ placedAt: named('a day ago') });
      orders.should.contain({ id: 'o-2', placedAt: named('a day ago') });
      orders.should.containExactly([{ placedAt: named('2 hours ago') }, { placedAt: named('a day ago') }, { id: 'o-1' }]);
      orders.where({ placedAt: named('a day ago') }).should.haveCount(1);
    });

    expect(checks).toHaveLength(4);
  });

  it('is met by a text that names its zone, as a body or a page gives a date', async () => {
    const reading = readingOf('the orders read');
    const read = observed([{ id: 'o-2', placedAt: '2026-03-02T11:00:00+01:00' }], reading, vocabularyOf) as Collection<{ id: string; placedAt: string }>;

    await expect(verifyingAttempt(reading, () => read.should.contain({ placedAt: named('a day ago') }))).resolves.toBeDefined();
  });

  it('gives its bounds, met from it on or up to it', async () => {
    const checks = await verifying((orders) => {
      orders.should.allMatch({ placedAt: named('two days ago').orLater() });
      orders.where({ placedAt: named('a day ago').orEarlier() }).should.haveCount(2);
      row(orders, 2).should.match({ placedAt: named('3 hours ago').orLater() });
    });

    expect(checks).toHaveLength(3);
  });

  it('reads now as a date the application wrote during the When', async () => {
    scenarioTimeline.stepStarts({}, true, new Date('2026-03-03T09:59:00.000Z'));
    const reading = readingOf('the orders cancelled');
    const read = observed([{ id: 'o-3', cancelledAt: new Date('2026-03-03T09:59:30.000Z') }], reading, vocabularyOf) as Collection<{ id: string; cancelledAt: Date }>;

    await expect(verifyingAttempt(reading, () => read.should.contain({ cancelledAt: now() }))).resolves.toBeDefined();
    await expect(verifying((orders) => orders.should.contain({ placedAt: now() }))).rejects.toThrow('No element matches { placedAt: now }');
  });

  // A system that hands back the object it was given returns the instant a Given wrote: its class is no difference.
  it('compares a date the author wrote with an instant read by its moment, whatever the class of either', async () => {
    const kept = readingOf('the orders kept');
    const orders = observed([{ id: 'o-2', placedAt: named('a day ago') }], kept, vocabularyOf) as unknown as Collection<{ id: string; placedAt: Date }>;

    await expect(verifyingAttempt(kept, () => orders.should.contain({ placedAt: new Date('2026-03-02T10:00:00.000Z') }))).resolves.toBeDefined();
    await expect(verifyingAttempt(kept, () => (orders[0] as Row<{ id: string; placedAt: Date }>).should.equal({ id: 'o-2', placedAt: new Date('2026-03-02T10:00:00.000Z') }))).resolves.toBeDefined();
    await expect(verifyingAttempt(reading, () => dateRead(named('a day ago')).should.equal(new Date('2026-03-02T10:00:00.000Z')))).resolves.toBeDefined();
  });

  it('says that a list of dates matches no instant, an instant being a rule of its own', async () => {
    const reading = readingOf('the dates read');
    const dates = observed([new Date('2026-03-01T10:00:00.000Z')], reading, vocabularyOf) as unknown as Collection<Date>;

    await expect(verifyingAttempt(reading, () => dates.should.contain(named('a day ago')))).rejects.toThrow('No observed element matches a day ago (2026-03-02T10:00:00.000Z)');
  });

  it('leaves a date the author wrote compared as it is, to the millisecond', async () => {
    await expect(verifying((orders) => row(orders, 1).should.match({ placedAt: new Date('2026-03-02T10:00:00.400Z') }))).rejects.toThrow(
      'It differs on — placedAt: expected Date(2026-03-02T10:00:00.400Z) ≠ observed Date(2026-03-02T10:00:00.000Z).',
    );
  });

  it('is written in a failure as the scenario wrote it, beside the date it names', async () => {
    await expect(verifying((orders) => row(orders, 2).should.match({ placedAt: named('a day ago') }))).rejects.toThrow(
      'It differs on — placedAt: expected a day ago (2026-03-02T10:00:00.000Z) ≠ observed Date(2026-03-03T08:00:00.000Z).',
    );
    await expect(verifying((orders) => row(orders, 0).should.match({ placedAt: named('a day ago').orLater() }))).rejects.toThrow(
      'It differs on — placedAt: expected a day ago or later (2026-03-02T10:00:00.000Z) ≠ observed Date(2026-03-02T09:00:00.000Z).',
    );
    await expect(verifying((orders) => orders.where({ placedAt: named('in 2 hours').orLater() }).should.haveCount(1))).rejects.toThrow('.where({ placedAt: in 2 hours or later (2026-03-03T12:00:00.000Z) })');
  });

  it('says why a date read without its zone meets no instant', async () => {
    const reading = readingOf('the orders read');
    const read = observed([{ id: 'o-2', placedAt: '2026-03-02 10:00:00' }], reading, vocabularyOf) as Collection<{ id: string; placedAt: string }>;

    await expect(verifyingAttempt(reading, () => read.should.contain({ id: 'o-2', placedAt: named('a day ago') }))).rejects.toThrow(
      'placedAt: "2026-03-02 10:00:00" has no time zone, so its instant is unknown and cannot be compared to "a day ago".',
    );
  });

  it('is accepted by equal, an instant being a value read within a second, and a bound refused, being a rule', async () => {
    const whole = { id: 'o-2', sku: 'LAMP-03', quantity: 1, status: 'PAID', lines: [{ sku: 'LAMP-03', price: 40 }, { sku: 'BULB-01', price: 3 }] };

    await expect(verifying((orders) => row(orders, 1).should.equal({ ...whole, placedAt: named('a day ago') }))).resolves.toHaveLength(1);
    await expect(verifying((orders) => row(orders, 1).should.equal({ ...whole, placedAt: named('a day ago').orLater() } as never))).rejects.toThrow(
      'The expected value gives a bound for placedAt, and equal compares whole values. Use match.',
    );
  });

  it('verifies a date read whole: equal with an instant, match with an instant or a bound', async () => {
    await expect(verifyingAttempt(reading, () => dateRead(new Date('2026-03-02T10:00:00.000Z')).should.equal(named('a day ago')))).resolves.toBeDefined();
    await expect(verifyingAttempt(reading, () => dateRead('2026-03-02T10:00:00Z').should.match(named('2 days ago').orLater()))).resolves.toBeDefined();
    await expect(verifyingAttempt(reading, () => dateRead(new Date('2026-03-02T10:00:00.000Z')).should.match(named('in an hour').orLater()))).rejects.toThrow(
      'Expected a date in an hour or later (2026-03-03T11:00:00.000Z), read Date(2026-03-02T10:00:00.000Z).',
    );
    await expect(verifyingAttempt(reading, () => dateRead(new Date('2026-03-02T10:00:00.000Z')).should.equal(named('a day ago').orLater() as never))).rejects.toThrow(
      'The expected value is a bound, and equal compares whole values. Use match.',
    );
  });
});

describe('an expected object with no field', () => {
  const refusal = 'it compares nothing';

  it.each([
    ['should.match', (orders: Collection<Order>) => row(orders, 0).should.match({})],
    ['should.contain', (orders: Collection<Order>) => orders.should.contain({})],
    ['should.contain given a list', (orders: Collection<Order>) => orders.should.contain([{ sku: 'MUG-01' }, {}])],
    ['should.containExactly', (orders: Collection<Order>) => orders.should.containExactly([{}, {}, {}])],
    ['should.containExactlyInOrder', (orders: Collection<Order>) => orders.should.containExactlyInOrder([{}, {}, {}])],
    ['should.allMatch', (orders: Collection<Order>) => orders.should.allMatch({})],
  ])('is refused by %s', async (_, verify) => {
    await expect(verifying(verify)).rejects.toThrow(refusal);
  });

  it('stays allowed in should.equal, which says the object has no field', async () => {
    await expect(verifying((orders) => row(orders, 0).should.equal({} as never))).rejects.toThrow('It differs on');
  });

  it('leaves an empty list under a field to the comparison', async () => {
    await expect(verifying((orders) => row(orders, 0).should.match({ lines: [] } as never))).rejects.toThrow('It differs on');
  });

  describe('under a field', () => {
    const delivered = (address: unknown) => {
      const reading = readingOf('the order');
      return verifyingAttempt(reading, () => (observed({ status: 'PAID', address }, reading, vocabularyOf) as unknown as Row<object>).should.match({ address: {} } as never));
    };

    it('expects an object that has no field', async () => {
      await expect(delivered({})).resolves.toBeDefined();
    });

    it.each([{ city: 'Lyon' }, null, 'Lyon', [], new Date(0), new Map([['city', 'Lyon']])])('fails on %j, naming the field', async (address) => {
      await expect(delivered(address)).rejects.toThrow(/It differs on — address/);
    });

    it('expects empty elements in a list given under a field', async () => {
      await expect(verifying((orders) => row(orders, 0).should.match({ lines: [{}] } as never))).rejects.toThrow(/It differs on — lines/);
    });
  });

  it('has where select the elements whose field is an empty object', async () => {
    await expect(verifying((orders) => orders.where({ lines: [{}] }).should.haveCount(1))).rejects.toThrow('none matches among the 3 observed');
  });

  it('leaves where to select every element', async () => {
    await expect(verifying((orders) => orders.where({}).should.haveCount(3))).resolves.toBeDefined();
  });
});
