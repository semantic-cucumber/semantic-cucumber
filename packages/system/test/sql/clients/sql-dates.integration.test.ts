import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mysql2Client } from '../../../src/sql/clients/mysql2.client';
import { pgClient } from '../../../src/sql/clients/pg.client';
import type { SqlClient } from '../../../src/sql/clients/sql-client';

/** Each engine plays when its URL is given: the bench of apps/demo-shop serves both (see its README). */
const engines = [
  ['mysql', process.env['CONTRACT_MYSQL_URL'], mysql2Client, 'CREATE TABLE IF NOT EXISTS dated_orders (id INT PRIMARY KEY, placed_on DATE, placed_at TIMESTAMP NULL)'],
  ['postgres', process.env['CONTRACT_POSTGRES_URL'], pgClient, 'CREATE TABLE IF NOT EXISTS dated_orders (id INTEGER PRIMARY KEY, placed_on DATE, placed_at TIMESTAMP)'],
] as const;

// The zones of a developer's machine: an hour ahead of UTC, and five hours behind, where a day read as local time is lost.
const ZONES = ['Europe/Paris', 'America/New_York'];

async function inProcessZone<T>(zone: string, act: () => Promise<T>): Promise<T> {
  const before = process.env['TZ'];
  process.env['TZ'] = zone;
  try {
    return await act();
  } finally {
    if (before === undefined) delete process.env['TZ'];
    else process.env['TZ'] = before;
  }
}

const iso = (value: unknown): string => (value instanceof Date ? value.toISOString() : String(value));

for (const [name, url, clientOf, ddl] of engines) {
  describe.skipIf(url === undefined)(`the dates of a ${name} database`, () => {
    // A connection per zone: a driver may read the zone of the process when it connects.
    const opened: SqlClient[] = [];
    const client = (): SqlClient => {
      const sql = clientOf(url as string);
      opened.push(sql);
      return sql;
    };

    beforeAll(async () => {
      const sql = client();
      await sql.query(ddl, []);
      await sql.query('DELETE FROM dated_orders', []);
      await sql.query("INSERT INTO dated_orders (id, placed_on, placed_at) VALUES (1, '2026-03-01', '2026-03-01 10:00:00')", []);
    });

    afterAll(async () => {
      await Promise.all(opened.map((sql) => sql.close()));
    });

    it.each(ZONES)('reads a date as its own day and a timestamp as the instant written, in %s', async (zone) => {
      const [row] = await inProcessZone(zone, () => client().query('SELECT placed_on, placed_at FROM dated_orders WHERE id = 1', []));

      expect([iso(row?.['placed_on']), iso(row?.['placed_at'])]).toEqual(['2026-03-01T00:00:00.000Z', '2026-03-01T10:00:00.000Z']);
    });

    it.each(ZONES)('finds the row by the instant it holds, a Date passed as a parameter, in %s', async (zone) => {
      const placeholder = name === 'mysql' ? '?' : '$1';
      const found = await inProcessZone(zone, () => client().query(`SELECT id FROM dated_orders WHERE placed_at = ${placeholder}`, [new Date('2026-03-01T10:00:00.000Z')]));

      expect(found.map((row) => Number(row['id']))).toEqual([1]);
    });
  });
}
