import { describe, expect, it } from 'vitest';
import { SqlDriver } from '../../src/sql/sql.driver';
import { mysqlDialect, postgresDialect } from '../../src/sql/clients/sql-dialect';
import type { Row, SqlClient, SqlValue } from '../../src/sql/clients/sql-client';

function fakeClient(tables: Record<string, Row[]>) {
  const executed: { sql: string; params: readonly SqlValue[] }[] = [];

  const client: SqlClient = {
    async query(sql, params) {
      executed.push({ sql, params });
      const table = /FROM `(\w+)`/.exec(sql)?.[1] ?? /DELETE FROM `(\w+)`/.exec(sql)?.[1];
      return table === undefined ? [] : [...(tables[table] ?? [])];
    },
    async close() {
      closed = true;
    },
  };

  let closed = false;
  return { client, executed, wasClosed: () => closed };
}

describe('SqlDriver on MySQL', () => {
  it('reads a table filtered by equalities', async () => {
    const { client, executed } = fakeClient({ shipment: [{ id: 1 }] });

    const rows = await new SqlDriver(client, mysqlDialect).rows('shipment', { id_order: 'O-1' });

    expect(rows).toEqual([{ id: 1 }]);
    expect(executed[0]!).toEqual({
      sql: 'SELECT * FROM `shipment` WHERE `id_order` = ?',
      params: ['O-1'],
    });
  });

  it('reads a whole table without a condition', async () => {
    const { client, executed } = fakeClient({ shipment: [] });

    await new SqlDriver(client, mysqlDialect).rows('shipment');

    expect(executed[0]!.sql).toBe('SELECT * FROM `shipment`');
  });

  // Question marks aligned by hand on a list of values hide their shifts; named keys do not.
  it('inserts a row from its named columns', async () => {
    const { client, executed } = fakeClient({});

    await new SqlDriver(client, mysqlDialect).insert('shipment', { id: 'sh1', id_order: 'O-1' });

    expect(executed[0]!).toEqual({
      sql: 'INSERT INTO `shipment` (`id`, `id_order`) VALUES (?, ?)',
      params: ['sh1', 'O-1'],
    });
  });

  it('refuses an insert without a column', async () => {
    const { client } = fakeClient({});

    await expect(new SqlDriver(client, mysqlDialect).insert('shipment', {})).rejects.toThrowError(
      /No column to insert/,
    );
  });

  it('deletes to prepare a scenario', async () => {
    const { client, executed } = fakeClient({});

    await new SqlDriver(client, mysqlDialect).deleteAll('shipment', { id_order: 'O-1' });

    expect(executed[0]!).toEqual({
      sql: 'DELETE FROM `shipment` WHERE `id_order` = ?',
      params: ['O-1'],
    });
  });

  it('closes the client it was given', async () => {
    const { client, wasClosed } = fakeClient({});

    await new SqlDriver(client, mysqlDialect).close();

    expect(wasClosed()).toBe(true);
  });

  describe('a table as an observable slice', () => {
    // What existed before the act is not the act's: exactly the false positive the corpus had.
    it('returns only the rows that appeared since the mark', async () => {
      const shipment: Row[] = [{ id: 1, id_order: 'O-1' }];
      const { client } = fakeClient({ shipment });
      const system = new SqlDriver(client, mysqlDialect).table('shipment', { id_order: 'O-1' });

      const mark = await system.mark();
      shipment.push({ id: 2, id_order: 'O-1' });

      const delta = await system.since(mark);

      expect(delta.created).toEqual([{ id: 2, id_order: 'O-1' }]);
      expect(delta.removed).toEqual([]);
    });

    it('is named after its table, for diagnostics', async () => {
      const { client } = fakeClient({ shipment: [] });

      expect(new SqlDriver(client, mysqlDialect).table('shipment').name).toBe('mysql:shipment');
    });

    // Without a key, an updated row counts as a removal and an addition; with it, as an update.
    it('follows the declared key to tell what the same row is', async () => {
      const shipment: Row[] = [{ id: 1, statut: 'ouverte' }];
      const { client } = fakeClient({ shipment });
      const driver = new SqlDriver(client, mysqlDialect);

      const byContent = driver.table('shipment');
      const byKey = driver.table('shipment', {}, 'id');

      const contentMark = await byContent.mark();
      const keyMark = await byKey.mark();
      shipment[0] = { id: 1, statut: 'fermée' };

      expect((await byContent.since(contentMark)).created).toHaveLength(1);
      expect(await byKey.since(keyMark)).toEqual({
        created: [],
        updated: [{ before: { id: 1, statut: 'ouverte' }, after: { id: 1, statut: 'fermée' } }],
        removed: [],
      });
    });

    // A cheap change signal: count + a content hash, scoped by the WHERE, so a
    // declared table can be watched every scenario without reading its rows.
    it('fingerprints a table by count and a content hash', async () => {
      const executed: string[] = [];
      const client: SqlClient = {
        async query(sql: string) {
          executed.push(sql);
          if (sql.includes('information_schema')) {
            return [{ column_name: 'id' }, { column_name: 'statut' }] as unknown as Row[];
          }
          if (sql.includes('SUM(CRC32')) return [{ n: 3, h: 42 }] as unknown as Row[];
          return [];
        },
        async close() {},
      };

      const table = new SqlDriver(client, mysqlDialect).table('shipment', { id_order: 'O-1' });
      const fingerprint = (table as { fingerprint?: () => Promise<string> }).fingerprint;

      expect(typeof fingerprint).toBe('function');
      expect(await fingerprint!()).toBe('3:42');

      const aggregate = executed.find((sql) => sql.includes('SUM(CRC32'));
      expect(aggregate).toContain("CONCAT_WS(0x1f, COALESCE(CONCAT('v', `id`), 'n'), COALESCE(CONCAT('v', `statut`), 'n'))");
      expect(aggregate).toContain('WHERE `id_order` = ?');
    });

    it('observes a table of another database, its columns looked up in that database', async () => {
      const executed: { sql: string; params: readonly SqlValue[] }[] = [];
      const client: SqlClient = {
        async query(sql: string, params: readonly SqlValue[] = []) {
          executed.push({ sql, params });
          if (sql.includes('information_schema')) return [{ column_name: 'sku' }] as unknown as Row[];
          if (sql.includes('SUM(CRC32')) return [{ n: 1, h: 7 }] as unknown as Row[];
          return [];
        },
        async close() {},
      };
      const driver = new SqlDriver(client, mysqlDialect);

      await driver.rows('inventory.stock');
      await driver.insert('inventory.stock', { sku: 'mug-blue' });
      const fingerprint = (driver.table('inventory.stock') as { fingerprint?: () => Promise<string> }).fingerprint;
      await fingerprint!();

      expect(executed[0]?.sql).toBe('SELECT * FROM `inventory`.`stock`');
      expect(executed[1]?.sql).toContain('INSERT INTO `inventory`.`stock`');
      const columns = executed.find((query) => query.sql.includes('information_schema'));
      expect(columns?.sql).toContain('TABLE_SCHEMA = ? AND TABLE_NAME = ?');
      expect(columns?.params).toEqual(['inventory', 'stock']);
      expect(executed.find((query) => query.sql.includes('SUM(CRC32'))?.sql).toContain('FROM `inventory`.`stock`');
    });

    it('also observes what a free query describes', async () => {
      const { client, executed } = fakeClient({ shipment: [] });

      const system = new SqlDriver(client, mysqlDialect).select(
        'mysql:accès permanents',
        'SELECT * FROM `shipment` JOIN `grant` ON 1 = 1 WHERE `expiration` IS NULL',
      );
      await system.mark();

      expect(system.name).toBe('mysql:accès permanents');
      expect(executed[0]!.sql).toContain('JOIN');
    });
  });
});

describe('SqlDriver writes', () => {
  it('stores an object in a JSON column as its text', async () => {
    const { client, executed } = fakeClient({});

    await new SqlDriver(client, mysqlDialect).insert('notification', { id: 'n1', data: { orderId: 'O-1' } });

    expect(executed[0]!.params).toEqual(['n1', '{"orderId":"O-1"}']);
  });

  it('updates rows with the neutral gesture, values before the condition', async () => {
    const { client, executed } = fakeClient({});

    await new SqlDriver(client, mysqlDialect).update('notification', { id: 'n1' }, { date: 42 });

    expect(executed[0]!).toEqual({ sql: 'UPDATE `notification` SET `date` = ? WHERE `id` = ?', params: [42, 'n1'] });
  });

  it('refuses an update without any column', async () => {
    const { client } = fakeClient({});

    await expect(new SqlDriver(client, mysqlDialect).update('notification', { id: 'n1' }, {})).rejects.toThrow(
      /No column to update/,
    );
  });
});

describe('SqlDriver on Postgres', () => {
  function recordingClient(answer: (sql: string) => Row[] = () => []) {
    const executed: { sql: string; params: readonly SqlValue[] }[] = [];
    const client: SqlClient = {
      async query(sql, params) {
        executed.push({ sql, params });
        return answer(sql);
      },
      async close() {},
    };
    return { driver: new SqlDriver(client, postgresDialect), executed };
  }

  it('writes the same gestures with double quotes and numbered placeholders', async () => {
    const { driver, executed } = recordingClient();

    await driver.rows('orders', { id: 'o-1' });
    await driver.insert('orders', { id: 'o-1', status: 'PLACED' });
    await driver.update('orders', { id: 'o-1' }, { status: 'CONFIRMED' });
    await driver.deleteAll('audit.order_events', { order_id: 'o-1' });

    expect(executed.map((query) => query.sql)).toEqual([
      'SELECT * FROM "orders" WHERE "id" = $1',
      'INSERT INTO "orders" ("id", "status") VALUES ($1, $2)',
      'UPDATE "orders" SET "status" = $1 WHERE "id" = $2',
      'DELETE FROM "audit"."order_events" WHERE "order_id" = $1',
    ]);
  });

  it('names its slices after the engine', () => {
    expect(recordingClient().driver.table('orders').name).toBe('postgres:orders');
  });

  it('fingerprints with a sum over hashtext, which every Postgres has, the columns read in the current schema', async () => {
    const { driver, executed } = recordingClient((sql) =>
      sql.includes('information_schema')
        ? ([{ column_name: 'id' }, { column_name: 'status' }] as Row[])
        : sql.includes('hashtext')
          ? ([{ n: '2', h: '-17' }] as Row[])
          : [],
    );

    const fingerprint = (driver.table('orders', { status: 'PLACED' }) as { fingerprint?: () => Promise<string> }).fingerprint;

    expect(await fingerprint!()).toBe('2:-17');
    expect(executed[0]).toEqual({
      sql: 'SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position',
      params: ['orders'],
    });
    expect(executed[1]!.sql).toBe(
      `SELECT COUNT(*) AS n, COALESCE(SUM(hashtext(concat_ws(chr(31), coalesce('v' || "id"::text, 'n'), coalesce('v' || "status"::text, 'n')))::bigint), 0) AS h FROM "orders" WHERE "status" = $1`,
    );
  });

  it('reads the columns of a qualified table in its schema', async () => {
    const { driver, executed } = recordingClient((sql) => (sql.includes('information_schema') ? ([{ column_name: 'event' }] as Row[]) : []));

    await (driver.table('audit.order_events') as { fingerprint?: () => Promise<string> }).fingerprint!();

    expect(executed[0]!.sql).toContain('table_schema = $1 AND table_name = $2');
    expect(executed[0]!.params).toEqual(['audit', 'order_events']);
  });
});

describe('the tables of a database, listed for what no view declares', () => {
  function catalogClient(names: readonly string[]) {
    const executed: { sql: string; params: readonly SqlValue[] }[] = [];
    const client: SqlClient = {
      async query(sql, params) {
        executed.push({ sql, params });
        return names.map((table_name) => ({ table_name }));
      },
      async close() {},
    };
    return { client, executed };
  }

  it('lists the base tables of the current MySQL schema', async () => {
    const { client, executed } = catalogClient(['orders', 'stock_entry']);

    await expect(new SqlDriver(client, mysqlDialect).tables()).resolves.toEqual(['orders', 'stock_entry']);
    expect(executed[0]!.sql).toBe(
      "SELECT TABLE_NAME AS table_name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'",
    );
  });

  it('lists the base tables of the current Postgres schema', async () => {
    const { client, executed } = catalogClient(['orders']);

    await expect(new SqlDriver(client, postgresDialect).tables()).resolves.toEqual(['orders']);
    expect(executed[0]!.sql).toBe(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'",
    );
  });

  it('lists nothing on an engine that cannot fingerprint, whose tables could not be watched cheaply', async () => {
    const { client, executed } = catalogClient(['orders']);
    const { fingerprint: _none, ...withoutFingerprint } = mysqlDialect;

    await expect(new SqlDriver(client, withoutFingerprint).tables()).resolves.toEqual([]);
    expect(executed).toEqual([]);
  });
});

describe('the primary key of a table, read in the catalog, which tells an updated row from a new one', () => {
  function keyClient(columns: readonly string[]) {
    const executed: { sql: string; params: readonly SqlValue[] }[] = [];
    const client: SqlClient = {
      async query(sql, params) {
        executed.push({ sql, params });
        return columns.map((column_name) => ({ column_name }));
      },
      async close() {},
    };
    return { client, executed };
  }

  it('reads the columns of the MySQL primary key, in their order', async () => {
    const { client, executed } = keyClient(['order_id', 'sku']);

    await expect(new SqlDriver(client, mysqlDialect).primaryKey('order_lines')).resolves.toEqual(['order_id', 'sku']);
    expect(executed[0]!).toEqual({
      sql:
        'SELECT COLUMN_NAME AS column_name FROM information_schema.KEY_COLUMN_USAGE ' +
        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = 'PRIMARY' ORDER BY ORDINAL_POSITION",
      params: ['order_lines'],
    });
  });

  it('reads the columns of the Postgres primary key in the current schema', async () => {
    const { client, executed } = keyClient(['id']);

    await expect(new SqlDriver(client, postgresDialect).primaryKey('orders')).resolves.toEqual(['id']);
    expect(executed[0]!).toEqual({
      sql:
        'SELECT kcu.column_name FROM information_schema.table_constraints tc ' +
        'JOIN information_schema.key_column_usage kcu ON kcu.constraint_name = tc.constraint_name ' +
        'AND kcu.table_schema = tc.table_schema AND kcu.table_name = tc.table_name ' +
        "WHERE tc.constraint_type = 'PRIMARY KEY' AND tc.table_schema = current_schema() AND tc.table_name = $1 " +
        'ORDER BY kcu.ordinal_position',
      params: ['orders'],
    });
  });

  it('reads none on an engine whose catalog says nothing of keys', async () => {
    const { client, executed } = keyClient(['id']);
    const { catalog: _none, ...withoutCatalog } = mysqlDialect;

    await expect(new SqlDriver(client, withoutCatalog).primaryKey('orders')).resolves.toEqual([]);
    expect(executed).toEqual([]);
  });
});
