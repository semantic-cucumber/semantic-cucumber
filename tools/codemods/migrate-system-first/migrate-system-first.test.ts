import { describe, expect, it } from 'vitest';
import { migrateSystemFirst } from './migrate-system-first';

const migrated = (source: string) => migrateSystemFirst(source).content;

describe('migrateSystemFirst', () => {
  it('gives a named system the first parameter, under its own name, the body unchanged', () => {
    expect(migrated(`Given.State('a shipment {id:string}', shippingDb, ({ id }) => shippingDb.seed(id));`)).toBe(
      `Given.State('a shipment {id:string}', shippingDb, (shippingDb, { id }) => shippingDb.seed(id));`,
    );
  });

  it('names a system reached by a path after its last segment, and reads it through the parameter', () => {
    expect(migrated(`Given.State('order {orderId:string}', accounts.readOrder, ({ orderId }) => accounts.readOrder.succeeds({ orderId }, { id: orderId }));`)).toBe(
      `Given.State('order {orderId:string}', accounts.readOrder, (readOrder, { orderId }) => readOrder.succeeds({ orderId }, { id: orderId }));`,
    );
  });

  it('migrates a Then.State, a ResourceInScope with its label, an async callback and a timed one', () => {
    expect(migrated(`Then.State('none for {id:string}', db, async ({ id }) => check(await db.of(id)));`)).toBe(
      `Then.State('none for {id:string}', db, async (db, { id }) => check(await db.of(id)));`,
    );
    expect(migrated(`Given.ResourceInScope('the orders of another customer', orderDb, 'another customer', ({ table }) => orderDb.insert(table));`)).toBe(
      `Given.ResourceInScope('the orders of another customer', orderDb, 'another customer', (orderDb, { table }) => orderDb.insert(table));`,
    );
    expect(migrated(`Then.State('open {id:string}', db, within('2s'), function (this: World, { id }) { return db.open(id); });`)).toBe(
      `Then.State('open {id:string}', db, within('2s'), function (this: World, db, { id }) { return db.open(id); });`,
    );
  });

  it('leaves a callback that reads nothing, one already migrated, and a fact declared alone', () => {
    const untouched = [
      `Given.State('inventory is unavailable', inventory.reserveStock, () => inventory.reserveStock.unavailable());`,
      `Given.State('a shipment {id:string}', db, (db, { id }) => db.seed(id));`,
      `Given.State('a shipment {id:string}').applyIn(db, (db, { id }) => db.seed(id));`,
    ];
    for (const source of untouched) expect(migrateSystemFirst(source)).toEqual({ content: source, migrated: 0, manual: [] });
  });

  it('leaves to a person what it cannot tell apart, and a name already taken in the callback', () => {
    const { manual } = migrateSystemFirst(
      [
        `Given.State('a', db, (named) => seed(named));`,
        `Given.State('b', systems[0], ({ id }) => seed(id));`,
        `Given.State('c {readOrder:string}', accounts.readOrder, ({ readOrder }) => accounts.readOrder.succeeds(readOrder));`,
      ].join('\n'),
      'x.ts',
    );

    expect(manual).toEqual([
      'x.ts:1  one parameter that does not destructure: the system first, or the named object? Write (system, { … }) by hand',
      'x.ts:2  the system is not a name nor a path: name the first parameter by hand',
      'x.ts:3  "readOrder" already names something in the callback: name the system parameter by hand',
    ]);
  });

  it('touches no other operation', () => {
    const source = `Then.SideEffect('a mail', mailbox, (mails, { to }) => check(mails, to));`;
    expect(migrated(source)).toBe(source);
  });
});
