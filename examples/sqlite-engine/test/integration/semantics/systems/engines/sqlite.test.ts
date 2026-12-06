import { describe, expect, it } from 'vitest';

import { sqliteClient, sqliteDialect, sqlitePathOf } from './sqlite.ts';

describe('the SQLite engine', () => {
  it('reads the database file from the URL', () => {
    expect(sqlitePathOf('sqlite:///tmp/shop.db')).toBe('/tmp/shop.db');
    expect(sqlitePathOf('sqlite://:memory:')).toBe(':memory:');
  });

  it('refuses a URL that names no file', () => {
    expect(() => sqlitePathOf('sqlite://')).toThrow(/names its file/);
  });

  it('passes an object as JSON text and a boolean as 0 or 1, which node:sqlite would refuse', () => {
    const dialect = sqliteDialect();

    expect(dialect.parameter({ status: 'sent' })).toBe('{"status":"sent"}');
    expect([dialect.parameter(true), dialect.parameter(false)]).toEqual([1, 0]);
    expect(dialect.parameter('text')).toBe('text');
  });

  it('opens nothing until the first query', async () => {
    await expect(sqliteClient('sqlite:///no/such/dir/shop.db').close()).resolves.toBeUndefined();
  });

  it('gives the rows of a query and nothing for a statement', async () => {
    const client = sqliteClient('sqlite://:memory:');

    expect(await client.query('CREATE TABLE t (a INTEGER)', [])).toEqual([]);
    await client.query('INSERT INTO t (a) VALUES (?)', [1]);
    expect(await client.query('SELECT a FROM t WHERE a = ?', [1])).toEqual([{ a: 1 }]);
    await client.close();
  });
});
