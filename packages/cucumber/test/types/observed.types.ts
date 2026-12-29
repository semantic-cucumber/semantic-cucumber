import assert from 'node:assert/strict';
import { ValueIs } from '../../src/vocabulary/expected-values/value-is';
import type { Instant } from '../../src/vocabulary/time/instant';
import type { ValueVocabulary } from '../../src/runtime/observed-values/vocabulary';
import type { Observed, ObservedCollection } from '../../src/runtime/observed-values/observed-types';

interface Line {
  sku: string;
  price: number;
}
interface Order {
  id: string;
  quantity: number;
  status: 'PAID' | 'CANCELLED';
  placedAt: Date;
  lines: Line[];
  payload: unknown;
}
interface Button {
  name: string;
  disabled: boolean;
}

declare const orders: ObservedCollection<Order>;
declare const updates: ObservedCollection<{ before: Order; after: Order }>;
declare const button: Observed<Button>;
declare const table: { hashes(): Record<string, string>[] };
declare const sku: string;
declare const docString: any; // eslint-disable-line @typescript-eslint/no-explicit-any
declare const placed: Instant;
declare const bodies: ObservedCollection<{ placedAt: string; at?: Date | null }>;
declare const rolesPerCall: ObservedCollection<string[]>;
declare function helper(rows: Observed<readonly Order[]>): number;
declare function readOnlyHelper(rows: readonly Order[]): number;
declare function writingHelper(rows: Order[]): number;

orders.should.contain({ id: 'o-1', lines: [{ sku }] });
orders.should.contain([{ id: 'o-1' }, { status: sku }]);
orders.should.contain(table);
orders.should.contain(docString);
rolesPerCall.should.contain([['support', 'admin']]);
orders.should.containExactly([{ id: 'o-1' }]);
orders.should.containExactly(table);
orders.should.containExactlyInOrder([{ id: 'o-1' }, { id: 'o-2' }]);
orders.should.allMatch({ status: 'PAID' });
orders.should.haveCount(2);
orders.should.haveAtLeast(1);
orders.should.beEmpty();
orders.should.satisfy((rows) => assert.equal(rows.length, 2));
orders.should.satisfy((rows) => {
  for (const order of rows) order.lines.should.haveAtLeast(1);
});

orders.where({ status: 'PAID' }).should.haveCount(1);
orders.where({ lines: [{ sku }] }).where({ quantity: 2 }).should.beEmpty();
orders.filter((order) => order.quantity > 1).should.haveCount(1);
orders.slice(0, 1).should.haveCount(1);
orders.filter((order, index, all) => all.findIndex((other) => other.id === order.id) === index).should.haveCount(2);
orders.map((order, index, all) => all.length - index + order.quantity).should.contain(3);
orders.toSorted((first, second) => first.quantity - second.quantity).should.containExactlyInOrder([{ id: 'o-2' }, { id: 'o-1' }]);
orders.toReversed().should.haveCount(2);
orders.concat(orders.slice(1), orders[0]!).should.haveCount(3);

orders[0]!.should.match({ status: 'PAID' });
orders[0]!.lines.should.contain({ sku });
orders[0]!.lines[0]!.should.match({ price: 12 });
orders.find((order) => order.id === 'o-1')?.should.match({ quantity: 2 });
orders.findLast((order) => order.id === 'o-1')?.should.match({ quantity: 2 });
orders.at(-1)?.should.match({ quantity: 2 });
updates[0]!.after.should.match({ status: 'CANCELLED' });
updates.where({ before: { status: 'PAID' } }).should.haveCount(1);
button.should.match({ disabled: true });

orders.map((order) => order.quantity).should.contain(2);
orders.map((order) => ({ id: order.id, lines: order.lines.length })).should.contain({ lines: 2 });
orders.flatMap((order) => order.lines).should.contain({ sku });
orders.map((order) => order.quantity).filter((quantity) => quantity > 1).should.haveCount(1);

orders.should.contain({ placedAt: placed });
orders.should.contain({ placedAt: placed.orLater() });
orders.should.containExactly([{ placedAt: placed.orEarlier() }]);
orders[0]!.should.match({ placedAt: placed.orEarlier() });
orders[0]!.should.equal({ id: 'o-1', quantity: 2, status: 'PAID', placedAt: placed, lines: [], payload: null });
orders.where({ placedAt: placed.orLater() }).should.haveCount(1);
bodies.should.contain({ placedAt: placed });
bodies.should.contain({ placedAt: placed.orLater(), at: placed });

const instant: Date = orders[0]!.placedAt;
const text: string = orders[0]!.id;
const payload: unknown = orders[0]!.payload;
const [first, ...others] = orders;
for (const order of orders) void order.should;
void [instant, text, payload, first, others];
void helper(orders);
void helper(orders.where({ status: 'PAID' }));
void orders.some((order) => order.quantity > 1);
void orders.reduce((sum, order) => sum + order.quantity, 0);
void JSON.stringify(orders);

declare const amount: { should: ValueVocabulary<number> };
declare const label: { should: ValueVocabulary<string> };
orders.should.contain({ id: ValueIs.present(), quantity: ValueIs.present(), placedAt: ValueIs.present(), lines: ValueIs.present(), payload: ValueIs.present() });
orders.should.contain({ quantity: ValueIs.greaterThan(1), status: ValueIs.oneOf('PAID', 'CANCELLED') });
orders.should.contain({ placedAt: ValueIs.after(placed), lines: [{ price: ValueIs.atMost(10), sku: ValueIs.oneOf('MUG-01') }] });
bodies.should.contain({ placedAt: ValueIs.before(new Date(0)), at: ValueIs.present() });
amount.should.match(ValueIs.atLeast(2));
label.should.match(ValueIs.oneOf('MUG-01'));

declare const counters: ObservedCollection<{ total: bigint }>;
counters.should.contain({ total: ValueIs.greaterThan(1) });

orders.should.contain({ id: ValueIs.null(), quantity: ValueIs.absent(), status: ValueIs.noneOf('CANCELLED'), placedAt: ValueIs.between(placed, new Date()) });
orders.should.contain({ quantity: ValueIs.between(1, 10), lines: [{ price: ValueIs.noneOf(0) }] });
counters.should.contain({ total: ValueIs.between(1, 10) });

// @ts-expect-error — a range of numbers reads a number, not a date.
orders.should.contain({ placedAt: ValueIs.between(1, 10) });

// @ts-expect-error — nor are its bounds a number and a date.
orders.should.contain({ quantity: ValueIs.between(1, new Date()) });

// @ts-expect-error — none of texts, where a number is read.
orders.should.contain({ quantity: ValueIs.noneOf('1') });

// @ts-expect-error — none of nothing would say nothing.
orders.should.contain({ status: ValueIs.noneOf() });

// @ts-expect-error — an object read is never absent nor null.
orders[0]!.should.match(ValueIs.absent());

// @ts-expect-error — an object is matched by its fields: present says nothing of a whole object read.
orders[0]!.should.match(ValueIs.present());

// @ts-expect-error — one of nothing would never be met.
orders.should.contain({ status: ValueIs.oneOf() });

// @ts-expect-error — a numeric bound reads a number, not a text.
orders.should.contain({ id: ValueIs.greaterThan(1) });

// @ts-expect-error — nor a date.
orders.should.contain({ placedAt: ValueIs.lessThan(1) });

// @ts-expect-error — a bound of dates reads a date or a text, not a number.
orders.should.contain({ quantity: ValueIs.after(placed) });

// @ts-expect-error — one of texts, where a number is read.
orders.should.contain({ quantity: ValueIs.oneOf('1') });

// @ts-expect-error — a constraint is a rule, and equal compares whole values.
orders[0]!.should.equal({ id: ValueIs.present(), quantity: 2, status: 'PAID', placedAt: placed, lines: [], payload: null });

// @ts-expect-error — nor on a value read alone.
amount.should.equal(ValueIs.atLeast(2));

// @ts-expect-error — a date is compared with a date or an instant, not with an object that has none of its fields.
orders.should.contain({ placedAt: {} });

// @ts-expect-error — nor with a text.
orders.should.contain({ placedAt: 'yesterday' });

// @ts-expect-error — a quantity is no date.
orders.should.contain({ quantity: placed });

// @ts-expect-error — a bound is a rule, and equal compares whole values.
orders[0]!.should.equal({ id: 'o-1', quantity: 2, status: 'PAID', placedAt: placed.orLater(), lines: [], payload: null });

// @ts-expect-error — a field the row does not have.
orders.should.contain({ skuu: 'MUG-01' });

// @ts-expect-error — strict: "2" is not 2.
orders.should.contain({ quantity: '2' });

// @ts-expect-error — strict at any depth: "12" is not 12.
orders.should.contain({ lines: [{ price: '12' }] });

// @ts-expect-error — an element that is itself an array is looked for wrapped in a list.
rolesPerCall.should.contain(['admin', 'support']);

// @ts-expect-error — a field the row does not have, in where.
orders.where({ skuu: 'MUG-01' });

// @ts-expect-error — containExactly takes a list.
orders.should.containExactly({ id: 'o-1' });

// @ts-expect-error — a scalar is verified on what holds it.
orders[0]!.id.should;

// @ts-expect-error — a date is verified on what holds it.
orders[0]!.placedAt.should;

// @ts-expect-error — a value the test wrote has nothing to verify it with.
[{ id: 'o-1' }].should;

// @ts-expect-error — what was observed is read, never written.
orders.push(orders[0]!);

// @ts-expect-error — what was observed is read, never written.
orders.sort();

// @ts-expect-error — what was observed is read, never written.
orders[0]!.status = 'PAID';

// @ts-expect-error — a helper that may write the rows does not receive what was observed.
void writingHelper(orders);

// @ts-expect-error — a row that holds an array is read-only in each of its parts, which a helper taking plain rows does not say.
void readOnlyHelper(orders);

// @ts-expect-error — the copy of a row is no longer what was observed.
({ ...orders[0]! }).should;

// @ts-expect-error — a function that returns its verdict would pass for a success when false.
orders.should.satisfy((rows) => rows.length === 2);

// @ts-expect-error — a collection has no state of an element.
orders.should.beDisabled();

// @ts-expect-error — a row is no collection.
orders[0]!.should.haveCount(1);
// @ts-expect-error — contain looks for an element in a collection, and a row is verified by match.
orders[0]!.should.contain({ status: 'PAID' });
// @ts-expect-error — match verifies one object, and a collection is verified by contain.
orders.should.match({ status: 'PAID' });

orders[0]!.should.match({ id: /^o-\d+$/, lines: [{ sku: /^MUG-/ }] });
orders.should.contain({ id: /^o-/ });
orders.where({ id: /^o-/ }).should.allMatch({ status: /^PAID$/ });
orders.should.containExactly([{ id: /^o-1$/ }, { id: /^o-2$/ }]);
orders.map((order) => order.id).should.contain(/^o-/);
// @ts-expect-error — an expression is matched by a text, and the quantity is a number.
orders[0]!.should.match({ quantity: /2/ });

orders[0]!.lines[0]!.should.equal({ sku, price: 12 });
// @ts-expect-error — equal compares whole values, and takes no expression.
orders[0]!.lines[0]!.should.equal({ sku: /^MUG-/, price: 12 });
// @ts-expect-error — equal expects every field the object carries.
orders[0]!.lines[0]!.should.equal({ sku });
// @ts-expect-error — and no field it does not carry.
orders[0]!.lines[0]!.should.equal({ sku, price: 12, discount: 0 });

orders.should.contain({ lines: ValueIs.ofLength(2) });
orders[0]!.should.match({ lines: ValueIs.ofLength(0) });

// @ts-expect-error — a text is no list.
orders.should.contain({ status: ValueIs.ofLength(4) });

// @ts-expect-error — nor a number.
orders.should.contain({ quantity: ValueIs.ofLength(1) });
