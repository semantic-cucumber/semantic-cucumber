import { describe, expect, it } from 'vitest';
import { insertedRows, sqlTable, sqlVerb } from '../../../src/model/sequence/sql-statement';

describe('reading an SQL statement', () => {
  it('takes the verb from the operation attribute before the text and the name', () => {
    expect(sqlVerb({ 'db.operation.name': 'UPDATE', 'db.query.text': 'select 1' }, 'x')).toBe('update');
    expect(sqlVerb({ 'db.query.text': '  INSERT INTO t' }, 'x')).toBe('insert');
    expect(sqlVerb({}, 'SELECT shop.orders')).toBe('select');
  });

  it('finds the target table, backquotes included', () => {
    expect(sqlTable({ 'db.query.text': 'UPDATE `shipment` SET a=?' })).toBe('shipment');
    expect(sqlTable({ 'db.query.text': 'select * from orders join user on 1' })).toBe('orders');
    // A table qualified by its base keeps it, or two bases would read alike.
    expect(sqlTable({ 'db.query.text': 'INSERT INTO audit.order_events (order_id) VALUES (?)' })).toBe('audit.order_events');
    expect(sqlTable({})).toBeUndefined();
  });

  it.each([
    ['INSERT INTO "orders" ("id") VALUES ($1)', 'orders'],
    ['INSERT INTO "public"."order_events" ("id") VALUES ($1)', 'public.order_events'],
    ['update "Orders" set "status" = $1', 'orders'],
    ['SELECT * FROM [dbo].[orders]', 'dbo.orders'],
    ['DELETE FROM `shop`.`orders`', 'shop.orders'],
    ['DELETE FROM "order-lines"', 'order-lines'],
    ['select * from (select id from "orders") t', 'orders'],
  ])('finds the table however its engine quotes it: %s', (statement, table) => {
    expect(sqlTable({ 'db.query.text': statement })).toBe(table);
  });

  it('rebuilds the rows of an INSERT whose names are in double quotes', () => {
    const attributes = { 'db.query.text': 'INSERT INTO "public"."orders" ("id", "status") VALUES ($1, $2)', 'db.query.parameters': '[1,"paid"]' };

    expect(insertedRows(attributes, 'INSERT')).toEqual([{ id: 1, status: 'paid' }]);
  });

  it('rebuilds the rows an INSERT wrote from the bound values', () => {
    const rows = insertedRows(
      { 'db.query.text': 'INSERT INTO `t` (`a`, b) VALUES (?, ?), (?, ?)', 'db.query.parameters': '[1,"x",2,"y"]' },
      'INSERT',
    );
    expect(rows).toEqual([
      { a: 1, b: 'x' },
      { a: 2, b: 'y' },
    ]);
  });

  it('gives up when the values do not spread over the columns', () => {
    const attributes = { 'db.query.text': 'INSERT INTO t (a, b) VALUES (?, ?)', 'db.query.parameters': '[1]' };
    expect(insertedRows(attributes, 'INSERT')).toBeUndefined();
  });

  it('rebuilds nothing for another verb or without readable values', () => {
    expect(insertedRows({ 'db.query.text': 'UPDATE t SET a=?', 'db.query.parameters': '[1]' }, 'x')).toBeUndefined();
    expect(insertedRows({ 'db.query.text': 'INSERT INTO t (a) VALUES (?)' }, 'x')).toBeUndefined();
  });
});
