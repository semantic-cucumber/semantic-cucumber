import { describe, expect, it } from 'vitest';
import { postgresDialect } from '../../src/sql/clients/sql-dialect';
import { compileWhere, quote, quoteTable } from '../../src/sql/where';

describe('compileWhere', () => {
  it('produces no clause without a condition', () => {
    expect(compileWhere({})).toEqual({ clause: '', values: [] });
  });

  it('parameterizes values rather than concatenating them', () => {
    const { clause, values } = compileWhere({ warehouse_id: 'W-1', action: 'restock' });

    expect(clause).toBe(' WHERE `warehouse_id` = ? AND `action` = ?');
    expect(values).toEqual(['W-1', 'restock']);
  });

  // `col = NULL` is never true in SQL: a soft-delete slice would always be empty.
  it('compiles null as IS NULL, without a parameter', () => {
    expect(compileWhere({ expected_back: null })).toEqual({ clause: ' WHERE `expected_back` IS NULL', values: [] });
  });

  // The protocol cannot parameterize identifiers, so they are refused rather than escaped.
  it('refuses an identifier that is not one', () => {
    expect(() => compileWhere({ 'id`; DROP TABLE x; --': 1 })).toThrowError(/is not a table or column name/);
    expect(() => quote('shipment WHERE 1=1')).toThrowError(/is not a table or column name/);
  });

  it('wraps a valid identifier in backticks', () => {
    expect(quote('shipment')).toBe('`shipment`');
  });
});

describe('quoteTable', () => {
  it('quotes a simple table name like an identifier', () => {
    expect(quoteTable('stock')).toBe('`stock`');
  });

  it('accepts a table of another database on the same server, each part quoted', () => {
    expect(quoteTable('inventory.stock')).toBe('`inventory`.`stock`');
  });

  it('refuses a name of more than two parts or with an invalid part', () => {
    expect(() => quoteTable('a.b.c')).toThrowError(/is not a table or column name/);
    expect(() => quoteTable('inventory.stock; DROP TABLE x')).toThrowError(/is not a table or column name/);
    expect(() => quoteTable('.stock')).toThrowError(/is not a table or column name/);
  });

  it('quotes each part with the engine’s quotes on Postgres', () => {
    expect(quoteTable('audit.order_events', postgresDialect)).toBe('"audit"."order_events"');
  });
});

describe('compileWhere on Postgres', () => {
  it('numbers its placeholders, from the position the caller gives', () => {
    expect(compileWhere({ id: 'o-1', status: 'PLACED' }, postgresDialect)).toEqual({
      clause: ' WHERE "id" = $1 AND "status" = $2',
      values: ['o-1', 'PLACED'],
    });
    expect(compileWhere({ id: 'o-1' }, postgresDialect, 3).clause).toBe(' WHERE "id" = $3');
  });

  it('numbers only the values it sends, a null in between taking no placeholder', () => {
    expect(compileWhere({ id: 'o-1', deleted_at: null, status: 'PLACED' }, postgresDialect)).toEqual({
      clause: ' WHERE "id" = $1 AND "deleted_at" IS NULL AND "status" = $2',
      values: ['o-1', 'PLACED'],
    });
  });
});

describe('a dotted key filters inside a JSON column', () => {
  it('reads the text at the path on MySQL', () => {
    expect(compileWhere({ 'payload.status': 'sent' }).clause).toBe(
      " WHERE JSON_UNQUOTE(JSON_EXTRACT(`payload`, '$.status')) = ?",
    );
  });

  it('reads the text at the path on Postgres, however deep', () => {
    expect(compileWhere({ 'payload.owner.name': 'Ann' }, postgresDialect).clause).toBe(
      ` WHERE ("payload" #>> '{owner,name}') = $1`,
    );
  });

  it('checks every segment of the path as an identifier', () => {
    expect(() => compileWhere({ "payload.x') OR 1=1 --": 'x' })).toThrowError(/is not a table or column name/);
  });
});
