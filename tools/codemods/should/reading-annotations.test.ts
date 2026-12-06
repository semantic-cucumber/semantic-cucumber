import { describe, expect, it } from 'vitest';
import { withoutReadingAnnotations } from './reading-annotations';

describe('the annotation an author wrote on what a check reads', () => {
  it('is removed from the callback of a verb, the type being the one the verb gives', () => {
    const source = `Then.Fact('the order is recorded')
  .createdIn(ordersDb.tables.orders, (created: OrderRow[], { sku }) => Asserts.contains(created, { sku }))
  .updatedIn(ordersDb.tables.orders, within('2s'), (updated: { before: OrderRow; after: OrderRow }[]) => Asserts.count(updated, 1));`;

    expect(withoutReadingAnnotations(source)).toBe(`Then.Fact('the order is recorded')
  .createdIn(ordersDb.tables.orders, (created, { sku }) => Asserts.contains(created, { sku }))
  .updatedIn(ordersDb.tables.orders, within('2s'), (updated) => Asserts.count(updated, 1));`);
  });

  it.each(['changedIn', 'createdIn', 'updatedIn', 'removedFrom', 'requested', 'sent', 'shown', 'appears', 'disappears'])('is removed for %s, under not as well', (verb) => {
    expect(withoutReadingAnnotations(`chain.${verb}(target, (read: Row[]) => read);`)).toBe(`chain.${verb}(target, (read) => read);`);
    expect(withoutReadingAnnotations(`chain.not.${verb}(target, immediately(), (read: Row[]) => read);`)).toBe(`chain.not.${verb}(target, immediately(), (read) => read);`);
  });

  it('is removed in a file written with JSX, read as such', () => {
    expect(withoutReadingAnnotations("const badge = <b>today's mug</b>; chain.shown(cart, (rows: Row[]) => rows);", 'cart.steps.tsx')).toBe(
      "const badge = <b>today's mug</b>; chain.shown(cart, (rows) => rows);",
    );
  });

  it('is removed from a function written with the keyword', () => {
    expect(withoutReadingAnnotations('chain.sent(mailbox.shipped, function (mails: Mail[], named) { return mails; });')).toBe(
      'chain.sent(mailbox.shipped, function (mails, named) { return mails; });',
    );
  });

  it('is kept on the second parameter, which the verb does not give', () => {
    const source = 'chain.createdIn(orders, (created, named: { sku: string }) => created);';

    expect(withoutReadingAnnotations(source)).toBe(source);
  });

  it('is kept where the browser hands a value it keeps, and in a call whose name is no verb', () => {
    const source = `chain.holdsIn(Browser.route, (route: string) => route);
rows.filter((row: Row) => row.id);
actor.performs(orderProduct, (created: OrderRow[]) => created);`;

    expect(withoutReadingAnnotations(source)).toBe(source);
  });

  it('leaves the rest of the file as it is, comments and spacing included', () => {
    const source = `// The orders of the day\nconst kept   =  1;\n\nchain.appears(toast, (toasts: Toast[]) => toasts); // shown\n`;

    expect(withoutReadingAnnotations(source)).toBe(`// The orders of the day\nconst kept   =  1;\n\nchain.appears(toast, (toasts) => toasts); // shown\n`);
  });
});

describe('the import of a type only the removed annotation read', () => {
  it('is removed with it, the other names of the import being kept', () => {
    const source = `import { ordersDb, type OrderRow, type OrderEventRow } from '../semantics/orders.db';
import type { OrderEvent } from '../semantics/events';

chain.createdIn(ordersDb.tables.orders, (created: OrderRow[]) => created);
chain.sent(events, (published: OrderEvent[]) => published);
const kept: OrderEventRow[] = [];
`;

    expect(withoutReadingAnnotations(source)).toBe(`import { ordersDb, type OrderEventRow } from '../semantics/orders.db';

chain.createdIn(ordersDb.tables.orders, (created) => created);
chain.sent(events, (published) => published);
const kept: OrderEventRow[] = [];
`);
  });

  it('is kept when the file reads the type elsewhere', () => {
    const source = `import { type OrderRow } from '../semantics/orders.db';

const first = (rows: readonly OrderRow[]) => rows[0];
chain.createdIn(orders, (created: OrderRow[]) => first(created));
`;

    expect(withoutReadingAnnotations(source)).toBe(`import { type OrderRow } from '../semantics/orders.db';

const first = (rows: readonly OrderRow[]) => rows[0];
chain.createdIn(orders, (created) => first(created));
`);
  });

  it('is kept when it was unread before, which is no business of this rule', () => {
    const source = `import { type Unread } from '../semantics/orders.db';

chain.createdIn(orders, (created: OrderRow[]) => created);
`;

    expect(withoutReadingAnnotations(source)).toContain("import { type Unread } from '../semantics/orders.db';");
  });

  it('leaves the comment written above an import it removes, and no empty line in its place', () => {
    const source = `// The steps of the orders.
import { type OrderRow } from '../semantics/orders.db';
import { ordersDb } from '../semantics/orders';

chain.createdIn(ordersDb.tables.orders, (created: OrderRow[]) => created);
`;

    expect(withoutReadingAnnotations(source)).toBe(`// The steps of the orders.
import { ordersDb } from '../semantics/orders';

chain.createdIn(ordersDb.tables.orders, (created) => created);
`);
  });

  it('keeps the default name of an import whose named types it removes', () => {
    const source = `import ordersDb, { type OrderRow } from '../semantics/orders.db';

chain.createdIn(ordersDb.tables.orders, (created: OrderRow[]) => created);
`;

    expect(withoutReadingAnnotations(source)).toBe(`import ordersDb from '../semantics/orders.db';

chain.createdIn(ordersDb.tables.orders, (created) => created);
`);
  });
});

describe('a callback written with the keyword, which names its world first', () => {
  it('keeps the annotation of this, and loses the one of what it reads', () => {
    expect(withoutReadingAnnotations('chain.sent(mailbox.shipped, function (this: ShopWorld, mails: Mail[]) { return mails; });')).toBe(
      'chain.sent(mailbox.shipped, function (this: ShopWorld, mails) { return mails; });',
    );
  });
});
