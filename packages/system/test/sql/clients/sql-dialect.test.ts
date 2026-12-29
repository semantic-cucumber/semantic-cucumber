import { describe, expect, it } from 'vitest';
import { Adapters } from '../../../src/adapters';

const dialects: readonly (readonly [string, Adapters.SqlDialect])[] = [
  ['mysql', Adapters.dialects.mysql],
  ['postgres', Adapters.dialects.postgres],
];

const inOneLine = (sql: string | undefined): string | undefined => sql?.replace(/\s+/g, ' ');

describe('what both dialects of the library share', () => {
  it.each(dialects)('names its engine %s, which the slices of its tables carry', (engine, dialect) => {
    expect(dialect.engine).toBe(engine);
  });

  it.each(dialects)('writes an object as the text of a JSON column on %s, and leaves a date to the driver of the engine', (_engine, dialect) => {
    const placedAt = new Date('2026-03-01T10:00:00.000Z');

    expect(dialect.parameter({ status: 'PLACED' })).toBe('{"status":"PLACED"}');
    expect(dialect.parameter(['mug', 'lamp'])).toBe('["mug","lamp"]');
    expect(dialect.parameter(placedAt)).toBe(placedAt);
    expect([dialect.parameter('mug'), dialect.parameter(3), dialect.parameter(false), dialect.parameter(null)]).toEqual(['mug', 3, false, null]);
  });
});

describe('the dialect of MySQL', () => {
  it('quotes an identifier with backticks, and gives every parameter the same placeholder', () => {
    expect(Adapters.dialects.mysql.quoteIdentifier('orders')).toBe('`orders`');
    expect([Adapters.dialects.mysql.placeholder(1), Adapters.dialects.mysql.placeholder(2)]).toEqual(['?', '?']);
  });

  it('reads a JSON path as text on MySQL, comparable to a parameter', () => {
    expect(Adapters.dialects.mysql.jsonText('`payload`', ['customer', 'name'])).toBe("JSON_UNQUOTE(JSON_EXTRACT(`payload`, '$.customer.name'))");
  });

  it('asks its catalog the full type of each column, which tells a boolean from an integer, in the base the table names or the current one', () => {
    const inTheCurrentBase = Adapters.dialects.mysql.catalog?.columnTypesOf?.(undefined, 'orders');
    const inAnotherBase = Adapters.dialects.mysql.catalog?.columnTypesOf?.('inventory', 'stock');

    expect(inOneLine(inTheCurrentBase?.sql)).toBe(
      'SELECT COLUMN_NAME AS column_name, COLUMN_TYPE AS column_type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    );
    expect(inTheCurrentBase?.params).toEqual(['orders']);
    expect(inOneLine(inAnotherBase?.sql)).toContain('WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?');
    expect(inAnotherBase?.params).toEqual(['inventory', 'stock']);
  });

  it('hashes each value marked on MySQL, so that a NULL is told from a value, and sums the rows, whatever their order', () => {
    expect(Adapters.dialects.mysql.fingerprint?.select(['`id`', '`status`'])).toBe(
      "COUNT(*) AS n, COALESCE(SUM(CRC32(CONCAT_WS(0x1f, COALESCE(CONCAT('v', `id`), 'n'), COALESCE(CONCAT('v', `status`), 'n')))), 0) AS h",
    );
  });
});

describe('the dialect of Postgres', () => {
  it('quotes an identifier with double quotes, and numbers its placeholders', () => {
    expect(Adapters.dialects.postgres.quoteIdentifier('orders')).toBe('"orders"');
    expect([Adapters.dialects.postgres.placeholder(1), Adapters.dialects.postgres.placeholder(2)]).toEqual(['$1', '$2']);
  });

  it('reads a JSON path as text on Postgres, comparable to a parameter', () => {
    expect(Adapters.dialects.postgres.jsonText('"payload"', ['customer', 'name'])).toBe(`("payload" #>> '{customer,name}')`);
  });

  it('asks its catalog the type of each column, in the schema the table names or the current one', () => {
    const inTheCurrentSchema = Adapters.dialects.postgres.catalog?.columnTypesOf?.(undefined, 'orders');
    const inAnotherSchema = Adapters.dialects.postgres.catalog?.columnTypesOf?.('audit', 'order_events');

    expect(inOneLine(inTheCurrentSchema?.sql)).toBe(
      'SELECT column_name, data_type AS column_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1',
    );
    expect(inTheCurrentSchema?.params).toEqual(['orders']);
    expect(inOneLine(inAnotherSchema?.sql)).toContain('WHERE table_schema = $1 AND table_name = $2');
    expect(inAnotherSchema?.params).toEqual(['audit', 'order_events']);
  });

  it('hashes each value marked on Postgres, so that a NULL is told from a value, and sums the rows, whatever their order', () => {
    expect(Adapters.dialects.postgres.fingerprint?.select(['"id"', '"status"'])).toBe(
      `COUNT(*) AS n, COALESCE(SUM(hashtext(concat_ws(chr(31), coalesce('v' || "id"::text, 'n'), coalesce('v' || "status"::text, 'n')))::bigint), 0) AS h`,
    );
  });
});
