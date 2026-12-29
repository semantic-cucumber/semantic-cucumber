import { describe, expect, it } from 'vitest';
import { type Row } from '@semantic-cucumber/system';
import { Adapters } from '@semantic-cucumber/system/adapters';
import { Drivers } from '@semantic-cucumber/system/internal';
import { UndeclaredTables } from '../../../../src/runtime/observation/undeclared/undeclared-tables';
import { SystemRegistry } from '../../../../src/runtime/systems/systems';
import { WatchCost } from '../../../../src/runtime/observation/watch-cost';
import type { AnyObservable } from '../../../../src/runtime/observation/observation';
import { builtByLibrary } from '../../../built-by-library';

/** A database listing its tables and fingerprinting each, `count:hash`; the test moves a table by changing its fingerprint. */
function database(fingerprints: Record<string, string>) {
  const queries: string[] = [];
  const client: Adapters.SqlClient = {
    async query(sql) {
      queries.push(sql);
      if (sql.includes('information_schema.TABLES')) return Object.keys(fingerprints).map((table_name) => ({ table_name }));
      if (sql.includes('information_schema')) return [{ column_name: 'id' }] as unknown as Row[];
      const table = /FROM `(\w+)`/.exec(sql)?.[1];
      const [n, h] = (fingerprints[table ?? ''] ?? '0:0').split(':');
      return [{ n, h }] as unknown as Row[];
    },
    async close() {},
  };
  return { driver: Drivers.sqlOver(client, Adapters.dialects.mysql), fingerprints, catalogReads: () => queries.filter((sql) => sql.includes('information_schema.TABLES')).length };
}

const declaredTable = (instance: string, table: string): AnyObservable => builtByLibrary({
  name: `db:view.${table}`,
  form: 'state',
  leaves: [],
  storedTable: { database: 'db:view', instance, table, sliced: false },
  mark: async () => [],
  since: async () => [],
});

describe('the tables no view declares, watched during the When', () => {
  it('names a table no view declares that the act wrote, with its database instance and the rows it gained', async () => {
    const { driver, fingerprints } = database({ shipment: '1:1', order_history: '0:0' });
    const watch = new UndeclaredTables({}, () => ({ default: driver }), { declaredStates: () => [declaredTable('default', 'shipment')] });

    await watch.baseline();
    fingerprints.order_history = '1:4';
    fingerprints.shipment = '2:2';
    await watch.snapshot();

    expect(watch.moved()).toEqual([{ database: 'default', table: 'order_history', countChange: 1 }]);
  });

  it('counts as declared a table of a view that asked not to be watched', async () => {
    const { driver, fingerprints } = database({ audit_log: '0:0' });
    const registry = new SystemRegistry();
    registry.define('db:audit', { tables: { entries: declaredTable('default', 'audit_log') } } as never, { watchUnassertedWrites: false });
    const watch = new UndeclaredTables({}, () => ({ default: driver }), registry);

    await watch.baseline();
    fingerprints.audit_log = '1:1';
    await watch.snapshot();

    expect(watch.moved()).toEqual([]);
  });

  it('still watches a table of the same name that a view declares in another database', async () => {
    const { driver, fingerprints } = database({ events: '0:0' });
    const watch = new UndeclaredTables({}, () => ({ audit: driver }), { declaredStates: () => [declaredTable('default', 'events')] });

    await watch.baseline();
    fingerprints.events = '1:1';
    await watch.snapshot();

    expect(watch.moved()).toEqual([{ database: 'audit', table: 'events', countChange: 1 }]);
  });

  it('counts as declared a table a view names with its schema', async () => {
    const { driver, fingerprints } = database({ shipment: '0:0' });
    const watch = new UndeclaredTables({}, () => ({ default: driver }), { declaredStates: () => [declaredTable('default', 'shop.shipment')] });

    await watch.baseline();
    fingerprints.shipment = '1:1';
    await watch.snapshot();

    expect(watch.moved()).toEqual([]);
  });

  it('leaves out the tables the project ignores, by name or by pattern', async () => {
    const { driver, fingerprints } = database({ flyway_schema_history: '0:0', audit_log: '0:0', audit: '0:0' });
    const watch = new UndeclaredTables({ ignore: ['flyway_schema_history', 'audit_*'] }, () => ({ default: driver }), { declaredStates: () => [] });

    await watch.baseline();
    for (const table of Object.keys(fingerprints)) fingerprints[table] = '1:1';
    await watch.snapshot();

    expect(watch.moved().map((moved) => moved.table)).toEqual(['audit']);
  });

  it('reads no table at all when the project turns the watch off', async () => {
    const { driver, fingerprints, catalogReads } = database({ order_history: '0:0' });
    const watch = new UndeclaredTables({ tables: false }, () => ({ default: driver }), { declaredStates: () => [] });

    await watch.baseline();
    fingerprints.order_history = '1:1';
    await watch.snapshot();

    expect(watch.moved()).toEqual([]);
    expect(catalogReads()).toBe(0);
  });

  it('lists the tables of a database once in the run, not at every scenario', async () => {
    const { driver, catalogReads } = database({ order_history: '0:0' });
    const watch = new UndeclaredTables({}, () => ({ default: driver }), { declaredStates: () => [] });

    await watch.baseline();
    await watch.snapshot();
    await watch.baseline();

    expect(catalogReads()).toBe(1);
  });

  it('names nothing where no snapshot followed the baseline', async () => {
    const { driver, fingerprints } = database({ order_history: '0:0' });
    const watch = new UndeclaredTables({}, () => ({ default: driver }), { declaredStates: () => [] });

    await watch.baseline();
    fingerprints.order_history = '1:1';

    expect(watch.moved()).toEqual([]);
  });

  it('forgets the previous scenario at the next baseline', async () => {
    const { driver, fingerprints } = database({ order_history: '0:0' });
    const watch = new UndeclaredTables({}, () => ({ default: driver }), { declaredStates: () => [] });
    await watch.baseline();
    fingerprints.order_history = '1:1';
    await watch.snapshot();

    await watch.baseline();

    expect(watch.moved()).toEqual([]);
  });

  it('times each table it fingerprints, and tells the cost which ones an act wrote', async () => {
    const { driver, fingerprints } = database({ order_history: '0:0', audit_log: '0:0' });
    let now = 0;
    const cost = new WatchCost(() => (now += 5));
    const watch = new UndeclaredTables({}, () => ({ default: driver }), { declaredStates: () => [] }, cost);

    await watch.baseline();
    fingerprints.order_history = '1:1';
    await watch.snapshot();
    watch.moved();

    expect(cost.summary()).toEqual([
      { name: 'default:order_history', ms: 10, written: true },
      { name: 'default:audit_log', ms: 10, written: false },
    ]);
  });

  it('watches nothing in a suite without a SQL database', async () => {
    const watch = new UndeclaredTables({}, () => ({}), { declaredStates: () => [] });

    await watch.baseline();
    await watch.snapshot();

    expect(watch.moved()).toEqual([]);
  });
});
