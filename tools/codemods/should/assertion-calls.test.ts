import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { rewrittenAssertions, type RewrittenFile } from './assertion-calls';
import { programWith } from './program-with';

const SHOP_TYPES = `
declare module '@semantic-cucumber/cucumber' {
  export const Asserts: {
    contains(observed: unknown, expected: unknown): void;
    exactly(observed: unknown, expected: unknown): void;
    every(observed: unknown, expected: unknown): void;
    count(observed: unknown, expected: number, options?: { where?: object }): void;
    present(observed: unknown): void;
    absent(observed: unknown): void;
    flipped(observed: unknown, expectation: { where?: object; from: object; to: object }): void;
    UI: unknown;
  };
  export const Then: { Fact(phrase: string): Chain; Result(phrase: string): ResultChain };
  export const Given: { Fact(phrase: string): Chain };
  export function within(duration: string): object;
}
interface ListChecks { contain(expected: unknown): void; containExactly(expected: unknown): void; allMatch(expected: object): void; haveCount(count: number): void; haveAtLeast(minimum: number): void; beEmpty(): void }
interface ObjectChecks { match(expected: object): void; equal(expected: object): void }
interface OrderRow { sku: string; quantity: number; status: string }
interface DataTable { hashes(): Record<string, string>[] }
type ObservedOrder = OrderRow & { readonly should: ObjectChecks };
interface ObservedOrders extends ReadonlyArray<ObservedOrder> {
  readonly should: ListChecks;
  where(expected: object): ObservedOrders;
  filter(keeps: (order: ObservedOrder) => unknown): ObservedOrders;
  slice(start?: number, end?: number): ObservedOrders;
}
type ObservedChange = { before: ObservedOrder; after: ObservedOrder };
interface ObservedChanges extends ReadonlyArray<ObservedChange> { readonly should: ListChecks }
interface Named { sku: string; quantity: number; table: DataTable }
interface Chain {
  readonly not: Chain;
  createdIn(target: string, check: (created: ObservedOrders, named: Named) => void): Chain;
  updatedIn(target: string, check: (updated: ObservedChanges, named: Named) => void): Chain;
  shown(target: string, check: (cart: ObservedOrder, named: Named) => void): Chain;
}
interface ResultChain { of(useCase: string, check: (result: { body: ObservedOrder }) => void): void }
declare function ordersIn(rows: ObservedOrders): ObservedOrders;
declare function plainOrdersIn(rows: ObservedOrders): OrderRow[];
declare const orders: string;
declare const shop: { rows: ObservedOrders };
declare const skus: string[];
declare const expected: { sku: string };
declare const maybeSku: { sku: string } | undefined;
declare const anything: any;
`;

const IMPORT = "import { Asserts, Then, within } from '@semantic-cucumber/cucumber';\n";

function rewritten(steps: string, fileName = '/shop/steps.ts'): RewrittenFile {
  const program = programWith(
    new Map([
      ['/shop/types.d.ts', SHOP_TYPES],
      [fileName, steps],
    ]),
    { strict: true, noEmit: true, target: ts.ScriptTarget.ES2022, types: [], jsx: ts.JsxEmit.Preserve },
  );
  return rewrittenAssertions(program.getSourceFile(fileName)!, program.getTypeChecker());
}

function sourceOf(steps: string): string {
  return rewritten(IMPORT + steps).source.split('\n').slice(1).join('\n');
}

function expectReportedAndLeft(steps: string, reason: string): void {
  const file = rewritten(IMPORT + steps);

  expect(file.source).toBe(IMPORT + steps);
  expect(file.reports).toContainEqual({ line: expect.any(Number), reason: expect.stringContaining(reason) });
  expect(file.rewrites).toEqual([]);
}

describe('an assertion on a collection that was observed', () => {
  it.each([
    ['Asserts.contains(created, { sku })', 'created.should.contain({ sku })'],
    ['Asserts.contains(created, [{ sku }])', 'created.should.contain([{ sku }])'],
    ['Asserts.contains(created, table)', 'created.should.contain(table)'],
    ['Asserts.exactly(created, [{ sku }])', 'created.should.containExactly([{ sku }])'],
    ['Asserts.every(created, { sku })', 'created.should.allMatch({ sku })'],
    ['Asserts.count(created, 2)', 'created.should.haveCount(2)'],
    ['Asserts.count(created, 1, { where: { sku } })', 'created.where({ sku }).should.haveCount(1)'],
    ['Asserts.present(created)', 'created.should.haveAtLeast(1)'],
    ['Asserts.absent(created)', 'created.should.beEmpty()'],
  ])('%s is carried by the collection as %s', (before, after) => {
    expect(sourceOf(`Then.Fact('the order is recorded').createdIn(orders, (created, { sku, table }) => ${before});`)).toBe(
      `Then.Fact('the order is recorded').createdIn(orders, (created, { sku, table }) => ${after});`,
    );
  });

  it('is carried by what a selection or a helper gives, its type carrying should', () => {
    const source = `Then.Fact('the mug is recorded').createdIn(orders, (created, { sku }) => {
  Asserts.contains(created.filter((order) => order.sku === sku), { quantity: 1 });
  Asserts.absent(created.slice(1));
  Asserts.contains(ordersIn(created), { sku });
});`;

    expect(sourceOf(source)).toBe(`Then.Fact('the mug is recorded').createdIn(orders, (created, { sku }) => {
  created.filter((order) => order.sku === sku).should.contain({ quantity: 1 });
  created.slice(1).should.beEmpty();
  ordersIn(created).should.contain({ sku });
});`);
  });

  it('keeps the return of the callback, and an expression that binds less tightly is put in parentheses', () => {
    const source = `Then.Fact('the cart is recorded').createdIn(orders, function (created) {
  return Asserts.contains(created as ObservedOrders, { status: 'paid' });
});`;

    expect(sourceOf(source)).toBe(`Then.Fact('the cart is recorded').createdIn(orders, function (created) {
  return (created as ObservedOrders).should.contain({ status: 'paid' });
});`);
  });

  it('keeps the expected value as it was written, across lines and with its comments', () => {
    const source = `Then.Fact('the order is recorded').createdIn(orders, (created, { sku, quantity }) =>
  Asserts.contains(created, {
    sku, // as ordered
    quantity,
  }),
);`;

    expect(sourceOf(source)).toBe(`Then.Fact('the order is recorded').createdIn(orders, (created, { sku, quantity }) =>
  created.should.contain({
    sku, // as ordered
    quantity,
  }),
);`);
  });

  it('counts by a where held in a name whose type cannot be undefined', () => {
    expect(sourceOf("const where = { sku: 'MUG-01' };\nThen.Fact('x').createdIn(orders, (created) => Asserts.count(created, 1, { where }));")).toBe(
      "const where = { sku: 'MUG-01' };\nThen.Fact('x').createdIn(orders, (created) => created.where(where).should.haveCount(1));",
    );
  });
});

describe('an assertion on one object that was observed', () => {
  it('becomes match when the expected value is an object written in place', () => {
    expect(sourceOf("Then.Fact('the cart shows the mug').shown('cart', (cart, { sku }) => Asserts.contains(cart, { sku }));")).toBe(
      "Then.Fact('the cart shows the mug').shown('cart', (cart, { sku }) => cart.should.match({ sku }));",
    );
    expect(sourceOf("Then.Result('the order is placed').of('placeOrder', (result) => Asserts.contains(result.body, { status: 'paid' }));")).toBe(
      "Then.Result('the order is placed').of('placeOrder', (result) => result.body.should.match({ status: 'paid' }));",
    );
  });

  it.each([
    ['a list', "Asserts.contains(cart, [{ sku: 'MUG-01' }])"],
    ['a table', 'Asserts.contains(cart, table)'],
    ['a name', 'Asserts.contains(cart, expected)'],
    ['a text', "Asserts.contains(cart, 'MUG-01')"],
  ])('is reported when the expected value is %s, which match does not take as contains did', (_case, assertion) => {
    expectReportedAndLeft(`Then.Fact('x').shown('cart', (cart, { table }) => ${assertion});`, 'match');
  });
});

describe('a changed row checked by flipped', () => {
  it('is looked for with its state before and after, where merged into before', () => {
    const source = `Then.Fact('the order is paid').updatedIn(orders, (updated, { sku }) =>
  Asserts.flipped(updated, { where: { sku }, from: { status: 'pending' }, to: { status: 'paid' } }),
);`;

    expect(sourceOf(source)).toBe(`Then.Fact('the order is paid').updatedIn(orders, (updated, { sku }) =>
  updated.should.contain({ before: { sku, status: 'pending' }, after: { status: 'paid' } }),
);`);
  });

  it('keeps from as before when no where is given, and spreads a where held in a name', () => {
    expect(sourceOf("Then.Fact('paid').updatedIn(orders, (updated) => Asserts.flipped(updated, { from: { status: 'pending' }, to: { status: 'paid' } }));")).toBe(
      "Then.Fact('paid').updatedIn(orders, (updated) => updated.should.contain({ before: { status: 'pending' }, after: { status: 'paid' } }));",
    );
    expect(sourceOf("Then.Fact('paid').updatedIn(orders, (updated, named) => Asserts.flipped(updated, { where: named, from: { status: 'pending' }, to: { status: 'paid' } }));")).toBe(
      "Then.Fact('paid').updatedIn(orders, (updated, named) => updated.should.contain({ before: { ...named, status: 'pending' }, after: { status: 'paid' } }));",
    );
  });

  it('writes a field given by where and by from once, with the value of from', () => {
    expect(sourceOf("Then.Fact('paid').updatedIn(orders, (updated, { sku }) => Asserts.flipped(updated, { where: { sku, status: 'new' }, from: { status: 'pending' }, to: { status: 'paid' } }));")).toBe(
      "Then.Fact('paid').updatedIn(orders, (updated, { sku }) => updated.should.contain({ before: { sku, status: 'pending' }, after: { status: 'paid' } }));",
    );
  });
});

describe('an assertion the rule cannot rewrite', () => {
  it.each([
    ['a first value without should', 'Asserts.contains(plainOrdersIn(created), { sku })', 'carries no should'],
    ['a fallback', 'Asserts.absent(created ?? [])', 'a fallback'],
    ['an array literal', 'Asserts.contains([created[0]], { sku })', 'an array written in place'],
    ['an optional chain', 'Asserts.contains(shop?.rows, { sku })', 'optional chain'],
    ['an empty expected list', 'Asserts.contains(created, [])', 'empty'],
    ['an expected list held in a name', 'Asserts.contains(created, skus)', 'may be empty'],
    ['an unknown method', '(Asserts.UI as any).enabled(created)', 'unknown'],
    ['a method of every object', 'Asserts.toString()', 'unknown'],
    ['a count with another option', "Asserts.count(created, 1, { where: { sku }, among: 2 })", 'options other than where'],
    ['a count by a where that may be undefined', 'Asserts.count(created, 1, { where: maybeSku })', 'undefined'],
    ['a count by a where of any type', 'Asserts.count(created, 1, { where: anything })', 'undefined'],
    ['a comment between the arguments', 'Asserts.contains(created /* every order */, { sku })', 'comment'],
    ['a comment after the last argument', 'Asserts.contains(created, { sku } /* the mug */)', 'comment'],
    ['a member read by brackets', "Asserts['present'](created)", 'read otherwise'],
  ])('is reported and left as it is: %s', (_case, assertion, reason) => {
    expectReportedAndLeft(`Then.Fact('x').createdIn(orders, (created, { sku }) => ${assertion});`, reason);
  });

  it('is reported in a flip whose expectation is no literal', () => {
    expectReportedAndLeft("const flip = { from: {}, to: {} };\nThen.Fact('x').updatedIn(orders, (updated) => Asserts.flipped(updated, flip));", 'no object literal');
  });

  it('is reported for a verb the object does not carry', () => {
    expectReportedAndLeft("Then.Fact('x').shown('cart', (cart) => Asserts.absent(cart));", 'carries no should with beEmpty');
  });

  it('is reported in the filter of a not, which selects and verifies nothing', () => {
    expectReportedAndLeft("Then.Fact('x').not.createdIn(orders, (created) => Asserts.absent(created));", 'not');
  });

  it('is reported outside the callback given to a Then, in a helper of the file', () => {
    const source = `function recorded(created: ObservedOrders, sku: string) {
  Asserts.contains(created, { sku });
}`;
    const file = rewritten(IMPORT + source);

    expect(file.source).toBe(IMPORT + source);
    expect(file.reports).toEqual([{ line: 3, reason: expect.stringContaining('outside the callback') }]);
  });

  it('is reported, inner and outer both, when one assertion is written inside another, the file staying valid', () => {
    expectReportedAndLeft(
      "Then.Fact('x').createdIn(orders, (created) => Asserts.count(created.filter((order) => (Asserts.contains(created, { sku: order.sku }), true)), 1));",
      'inside another',
    );
    const file = rewritten(IMPORT + "Then.Fact('x').createdIn(orders, (created) => Asserts.count(created.filter((order) => (Asserts.contains(created, { sku: order.sku }), true)), 1));");
    expect(file.reports).toHaveLength(2);
  });
});

describe('the Asserts the rule recognises', () => {
  it('is the one of the library under another name, whose import goes once unread', () => {
    const file = rewritten(`import { Asserts as Checks, Then } from '@semantic-cucumber/cucumber';
Then.Fact('x').createdIn(orders, (created) => Checks.absent(created));
`);

    expect(file.source).toBe(`import { Then } from '@semantic-cucumber/cucumber';
Then.Fact('x').createdIn(orders, (created) => created.should.beEmpty());
`);
  });

  it('is the one read from the library imported whole', () => {
    expect(rewritten(`import * as library from '@semantic-cucumber/cucumber';
library.Then.Fact('x').createdIn(orders, (created) => library.Asserts.absent(created));
`).source).toBe(`import * as library from '@semantic-cucumber/cucumber';
library.Then.Fact('x').createdIn(orders, (created) => created.should.beEmpty());
`);
  });

  it('is not a local object of the same name, which is neither rewritten nor reported', () => {
    const source = `${IMPORT}Then.Fact('x').createdIn(orders, (created) => {
  const Asserts = { present(_rows: unknown) {} };
  Asserts.present(created);
});
`;
    const file = rewritten(source);

    expect(file.source).toBe(source);
    expect(file.reports).toEqual([]);
  });

  it('is rewritten in a file written with JSX', () => {
    const file = rewritten(`${IMPORT}const badge = <b>mug</b>;\nThen.Fact('x').createdIn(orders, (created) => Asserts.absent(created));\n`, '/shop/steps.tsx');

    expect(file.source).toBe("import { Then, within } from '@semantic-cucumber/cucumber';\nconst badge = <b>mug</b>;\nThen.Fact('x').createdIn(orders, (created) => created.should.beEmpty());\n");
  });
});

describe('what the rule tells of the file', () => {
  it('lists each rewrite with its line and the verb written', () => {
    const file = rewritten(`${IMPORT}Then.Fact('x').createdIn(orders, (created) => {
  Asserts.contains(created, { sku: 'MUG-01' });
  Asserts.absent(created.filter((order) => order.quantity === 0));
});`);

    expect(file.rewrites).toEqual([
      { line: 3, verb: 'contain' },
      { line: 4, verb: 'beEmpty' },
    ]);
  });
});

describe('the import of Asserts', () => {
  it('is removed once nothing reads it, the other names being kept', () => {
    expect(rewritten(`${IMPORT}Then.Fact('x').createdIn(orders, (created) => Asserts.absent(created));\n`).source).toBe(
      "import { Then, within } from '@semantic-cucumber/cucumber';\nThen.Fact('x').createdIn(orders, (created) => created.should.beEmpty());\n",
    );
  });

  it('is kept while an assertion left as it is still reads it', () => {
    const source = `${IMPORT}Then.Fact('x').createdIn(orders, (created) => {
  Asserts.absent(created);
  Asserts.contains(plainOrdersIn(created), { sku: 'MUG-01' });
});
`;

    expect(rewritten(source).source.startsWith(IMPORT)).toBe(true);
  });

  it('is kept in a file where nothing was rewritten, unread as it may be', () => {
    const source = `${IMPORT}Then.Fact('x').createdIn(orders, (created) => created.should.beEmpty());\n`;

    expect(rewritten(source).source).toBe(source);
  });

  it('is removed with its declaration when it was the only name imported', () => {
    const source = `import { Asserts } from '@semantic-cucumber/cucumber';
import { Then } from '@semantic-cucumber/cucumber';
Then.Fact('x').createdIn(orders, (created) => Asserts.absent(created));
`;

    expect(rewritten(source).source).toBe(`import { Then } from '@semantic-cucumber/cucumber';
Then.Fact('x').createdIn(orders, (created) => created.should.beEmpty());
`);
  });

  it('leaves the layout and the comments of an import written on several lines', () => {
    const source = `import {
  // what the steps are made of
  Given,
  Asserts,
  Then,
} from '@semantic-cucumber/cucumber';
Then.Fact('x').createdIn(orders, (created) => Asserts.absent(created));
`;

    expect(rewritten(source).source).toBe(`import {
  // what the steps are made of
  Given,
  Then,
} from '@semantic-cucumber/cucumber';
Then.Fact('x').createdIn(orders, (created) => created.should.beEmpty());
`);
  });

  it('is cut cleanly when it comes last', () => {
    expect(rewritten("import { Then, Asserts } from '@semantic-cucumber/cucumber';\nThen.Fact('x').createdIn(orders, (created) => Asserts.absent(created));\n").source).toBe(
      "import { Then } from '@semantic-cucumber/cucumber';\nThen.Fact('x').createdIn(orders, (created) => created.should.beEmpty());\n",
    );
  });
});
