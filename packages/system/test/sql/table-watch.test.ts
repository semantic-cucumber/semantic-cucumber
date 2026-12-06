import { describe, expect, it } from 'vitest';
import { SqlDriver } from '../../src/sql/sql.driver';
import { mysqlDialect } from '../../src/sql/clients/sql-dialect';
import type { Row, SqlClient } from '../../src/sql/clients/sql-client';
import { fingerprintTables, movedTables } from '../../src/sql/table-watch';

/** A database whose tables answer a fingerprint each, `count:hash`, and list their columns. */
function fingerprintingClient(fingerprints: Record<string, { n: number; h: number }>) {
  const client: SqlClient = {
    async query(sql) {
      if (sql.includes('information_schema')) return [{ column_name: 'id' }] as unknown as Row[];
      const table = /FROM `(\w+)`/.exec(sql)?.[1];
      const fingerprint = table === undefined ? undefined : fingerprints[table];
      return fingerprint === undefined ? [] : ([fingerprint] as unknown as Row[]);
    },
    async close() {},
  };
  return client;
}

describe('the fingerprints of whole tables, the common ground of what watches a database', () => {
  it('fingerprints each table it is given, whole', async () => {
    const driver = new SqlDriver(fingerprintingClient({ stock: { n: 2, h: 7 }, audit: { n: 0, h: 0 } }), mysqlDialect);

    const fingerprints = await fingerprintTables(driver, ['stock', 'audit']);

    expect([...fingerprints]).toEqual([
      ['stock', '2:7'],
      ['audit', '0:0'],
    ]);
  });

  it('fingerprints nothing on an engine that cannot hash, rather than reading every row', async () => {
    const { fingerprint: _none, ...withoutFingerprint } = mysqlDialect;
    const driver = new SqlDriver(fingerprintingClient({ stock: { n: 2, h: 7 } }), withoutFingerprint);

    expect((await fingerprintTables(driver, ['stock'])).size).toBe(0);
  });
});

describe('the tables that moved between two instants', () => {
  it('names the tables whose fingerprint changed, with how many rows they gained or lost', () => {
    const before = new Map([
      ['stock', '2:7'],
      ['audit', '5:1'],
      ['session', '1:3'],
    ]);
    const after = new Map([
      ['stock', '3:9'],
      ['audit', '5:1'],
      ['session', '0:0'],
    ]);

    expect(movedTables(before, after)).toEqual([
      { table: 'stock', countChange: 1 },
      { table: 'session', countChange: -1 },
    ]);
  });

  it('names a table updated in place, its row count unchanged', () => {
    expect(movedTables(new Map([['stock', '2:7']]), new Map([['stock', '2:8']]))).toEqual([{ table: 'stock', countChange: 0 }]);
  });

  it('names no table fingerprinted at one instant only, which cannot be compared', () => {
    expect(movedTables(new Map([['stock', '2:7']]), new Map([['created_later', '1:1']]))).toEqual([]);
  });

  it('leaves the count unsaid where a fingerprint does not lead with one', () => {
    expect(movedTables(new Map([['stock', 'abc']]), new Map([['stock', 'def']]))).toEqual([{ table: 'stock' }]);
  });
});
