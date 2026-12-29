import { describe, expect, it } from 'vitest';
import type { Row } from '@semantic-cucumber/system';
import type { WatchedRows } from '@semantic-cucumber/system/internal';
import type { AnyObservable } from '../../../../src/runtime/observation/observation';
import { TableTouches, type ObservedDatabase } from '../../../../src/runtime/observation/touches/table-touches';
import { SystemRegistry } from '../../../../src/runtime/systems/systems';
import { builtByLibrary } from '../../../built-by-library';

class Tables implements WatchedRows {
  constructor(
    private readonly content: Record<string, Row[]>,
    private readonly keys: Record<string, string[]> = {},
  ) {}

  set(table: string, rows: Row[]): void {
    this.content[table] = rows;
  }

  async fingerprint(table: string): Promise<string> {
    const rows = this.content[table] ?? [];
    return `${rows.length}:${JSON.stringify(rows)}`;
  }

  async rows(table: string): Promise<readonly Row[]> {
    return this.content[table] ?? [];
  }

  async primaryKey(table: string): Promise<readonly string[]> {
    return this.keys[table] ?? [];
  }
}

const database = (instance: string, source: Tables, tables: string[]): ObservedDatabase => ({ instance, source, tables: async () => tables });

/** A table a view of the project declares, as `Systems.SqlDatabase.with` names it: the view, then the table's key. */
const declaredTable = (view: string, key: string, instance: string, table: string, sliced = false): AnyObservable =>
  (builtByLibrary({ name: `${view}.${key}`, form: 'state', mark: async () => 0, since: async () => [], storedTable: { database: view, instance, table, sliced } })) as AnyObservable;

const LIMITS = { maxRows: 2000, maxChangesPerStep: 50, maxText: 65536 };

describe('the rows of every table a step touched, declared or not', () => {
  it('says each row a step created, updated or removed, in the database it lives in', async () => {
    const tables = new Tables({ order_history: [] }, { order_history: ['id'] });
    const touches = new TableTouches(() => [database('default', tables, ['order_history'])], { declaredStates: () => [] }, [], LIMITS);

    await touches.start();
    tables.set('order_history', [{ id: 7, order: 'o1' }]);

    expect(await touches.next()).toEqual([{ kind: 'row', database: 'default', table: 'order_history', change: 'created', key: { id: 7 }, after: { id: 7, order: 'o1' } }]);
  });

  it('gives a table two views declare to the watched one, though the unwatched one was declared first', async () => {
    const tables = new Tables({ orders: [] }, { orders: ['id'] });
    const registry = new SystemRegistry();
    const whole = (view: string) => ({ tables: { orders: Object.assign(declaredTable(view, 'orders', 'default', 'orders'), { leaves: [] }) } }) as never;
    registry.define('db:archive', whole('db:archive'), { watchUnassertedWrites: false });
    registry.define('db:orders', whole('db:orders'));
    const touches = new TableTouches(() => [database('default', tables, ['orders'])], registry, [], LIMITS);

    await touches.start();
    tables.set('orders', [{ id: 'o-1' }]);

    expect(await touches.next()).toEqual([expect.objectContaining({ systemKey: 'db:orders', part: 'orders' })]);
  });

  it('names the declared system a table belongs to and its table in it, a whole table rather than a slice of it', async () => {
    const tables = new Tables({ orders: [] }, { orders: ['id'] });
    const declared = [declaredTable('db:pendingOrders', 'pending', 'default', 'orders', true), declaredTable('db:orders', 'orders', 'default', 'shop.orders')];
    const touches = new TableTouches(() => [database('default', tables, ['orders'])], { declaredStates: () => declared }, [], LIMITS);

    await touches.start();
    tables.set('orders', [{ id: 'o-1' }]);

    expect(await touches.next()).toEqual([
      { kind: 'row', database: 'default', table: 'orders', change: 'created', key: { id: 'o-1' }, after: { id: 'o-1' }, systemKey: 'db:orders', part: 'orders' },
    ]);
  });

  it('watches a table the project declares in another base, which the catalogue of the current one does not list', async () => {
    const tables = new Tables({ orders: [], 'audit.order_events': [] });
    const touches = new TableTouches(
      () => [database('default', tables, ['orders'])],
      { declaredStates: () => [declaredTable('db:audit', 'events', 'default', 'audit.order_events')] },
      [],
      LIMITS,
    );

    await touches.start();
    tables.set('audit.order_events', [{ order_id: 'o-1', event: 'CANCELLED' }]);

    expect(await touches.next()).toEqual([
      { kind: 'row', database: 'default', table: 'audit.order_events', change: 'created', after: { order_id: 'o-1', event: 'CANCELLED' }, systemKey: 'db:audit', part: 'events' },
    ]);
  });

  it('names no system for a table of another database, of the same name', async () => {
    const tables = new Tables({ orders: [] });
    const touches = new TableTouches(() => [database('audit', tables, ['orders'])], { declaredStates: () => [declaredTable('db:orders', 'orders', 'default', 'orders')] }, [], LIMITS);

    await touches.start();
    tables.set('orders', [{ id: 1 }]);

    expect(await touches.next()).toEqual([{ kind: 'row', database: 'audit', table: 'orders', change: 'created', after: { id: 1 } }]);
  });

  it('leaves out the tables the project ignores, `*` matching any run of characters', async () => {
    const tables = new Tables({ flyway_schema_history: [], audit_log: [], orders: [] });
    const touches = new TableTouches(() => [database('default', tables, ['flyway_schema_history', 'audit_log', 'orders'])], { declaredStates: () => [] }, ['flyway_schema_history', 'audit_*'], LIMITS);

    await touches.start();
    tables.set('flyway_schema_history', [{ v: 2 }]);
    tables.set('audit_log', [{ at: 1 }]);

    expect(await touches.next()).toEqual([]);
  });

  it('says a table too large to keep by its count, and the changes past the limit by their number', async () => {
    const tables = new Tables({ audit: [{ id: 1 }, { id: 2 }, { id: 3 }], events: [] }, { audit: ['id'], events: ['id'] });
    const touches = new TableTouches(() => [database('default', tables, ['audit', 'events'])], { declaredStates: () => [] }, [], { ...LIMITS, maxRows: 2, maxChangesPerStep: 1 });

    await touches.start();
    tables.set('audit', [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]);
    tables.set('events', [{ id: 1 }, { id: 2 }]);

    expect(await touches.next()).toEqual([
      { kind: 'rows', database: 'default', table: 'audit', countChange: 1 },
      { kind: 'row', database: 'default', table: 'events', change: 'created', key: { id: 1 }, after: { id: 1 } },
      { kind: 'unlisted', database: 'default', table: 'events', count: 1 },
    ]);
  });
});
