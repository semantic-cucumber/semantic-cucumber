import { describe, expect, it } from 'vitest';
import type { Row } from '../../src/sql/clients/sql-client';
import { TableRowsWatch, type WatchedRows } from '../../src/sql/row-watch';

/** Tables held in memory: a step changes them, and the source counts what is read. */
class Tables implements WatchedRows {
  readonly reads: string[] = [];

  constructor(
    private readonly content: Record<string, Row[]>,
    private readonly keys: Record<string, string[]> = {},
  ) {}

  set(table: string, rows: Row[]): void {
    this.content[table] = rows;
  }

  /** `count:hash`, as an engine fingerprints a table. */
  async fingerprint(table: string): Promise<string> {
    const rows = this.content[table] ?? [];
    return `${rows.length}:${JSON.stringify(rows)}`;
  }

  async rows(table: string): Promise<readonly Row[]> {
    this.reads.push(table);
    return this.content[table] ?? [];
  }

  async primaryKey(table: string): Promise<readonly string[]> {
    return this.keys[table] ?? [];
  }
}

const LIMITS = { maxRows: 2000, maxChangesPerStep: 50, maxText: 65536 };

async function watching(tables: Tables, names: string[], limits = LIMITS): Promise<TableRowsWatch> {
  const watch = new TableRowsWatch(tables, names, limits);
  await watch.start();
  return watch;
}

describe('the rows a step changed, table by table', () => {
  it('says a row a step created, with its key and its values', async () => {
    const tables = new Tables({ orders: [] }, { orders: ['id'] });
    const watch = await watching(tables, ['orders']);

    tables.set('orders', [{ id: 'order-add-1', owner: null }]);

    expect(await watch.next()).toEqual([
      { table: 'orders', kind: 'rows', changes: [{ change: 'created', key: { id: 'order-add-1' }, after: { id: 'order-add-1', owner: null } }], omitted: 0 },
    ]);
  });

  it('says a row a step updated in a table with a key, before and after', async () => {
    const tables = new Tables({ orders: [{ id: 'o1', owner: null }] }, { orders: ['id'] });
    const watch = await watching(tables, ['orders']);

    tables.set('orders', [{ id: 'o1', owner: 'u1' }]);

    expect(await watch.next()).toEqual([
      {
        table: 'orders',
        kind: 'rows',
        changes: [{ change: 'updated', key: { id: 'o1' }, before: { id: 'o1', owner: null }, after: { id: 'o1', owner: 'u1' } }],
        omitted: 0,
      },
    ]);
  });

  it('says a row a step removed, as it was', async () => {
    const tables = new Tables({ orders: [{ id: 'o1', owner: null }] }, { orders: ['id'] });
    const watch = await watching(tables, ['orders']);

    tables.set('orders', []);

    expect(await watch.next()).toEqual([
      { table: 'orders', kind: 'rows', changes: [{ change: 'removed', key: { id: 'o1' }, before: { id: 'o1', owner: null } }], omitted: 0 },
    ]);
  });

  it('reads a row changed in a table without a key as one removed and one created, never updated', async () => {
    const tables = new Tables({ events: [{ order: 'o1', action: 'PLACE' }] });
    const watch = await watching(tables, ['events']);

    tables.set('events', [{ order: 'o1', action: 'CANCEL' }]);

    expect(await watch.next()).toEqual([
      {
        table: 'events',
        kind: 'rows',
        changes: [
          { change: 'created', after: { order: 'o1', action: 'CANCEL' } },
          { change: 'removed', before: { order: 'o1', action: 'PLACE' } },
        ],
        omitted: 0,
      },
    ]);
  });

  it('compares each step with the state the step before left', async () => {
    const tables = new Tables({ orders: [] }, { orders: ['id'] });
    const watch = await watching(tables, ['orders']);

    tables.set('orders', [{ id: 'o1' }]);
    await watch.next();
    tables.set('orders', [{ id: 'o1' }, { id: 'o2' }]);

    expect(await watch.next()).toEqual([{ table: 'orders', kind: 'rows', changes: [{ change: 'created', key: { id: 'o2' }, after: { id: 'o2' } }], omitted: 0 }]);
  });

  it('says nothing of a step that changed nothing, and reads again only the tables whose fingerprint moved', async () => {
    const tables = new Tables({ orders: [{ id: 'o1' }], products: [{ id: 'p1' }] }, { orders: ['id'], products: ['id'] });
    const watch = await watching(tables, ['orders', 'products']);
    tables.reads.length = 0;

    expect(await watch.next()).toEqual([]);
    tables.set('products', [{ id: 'p1' }, { id: 'p2' }]);
    await watch.next();

    expect(tables.reads).toEqual(['products']);
  });

  it('keeps no rows of a table larger than the limit, and says its change by its count alone', async () => {
    const tables = new Tables({ audit: [{ id: 1 }, { id: 2 }, { id: 3 }] }, { audit: ['id'] });
    const watch = await watching(tables, ['audit'], { ...LIMITS, maxRows: 2 });

    tables.set('audit', [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }]);

    expect(await watch.next()).toEqual([{ table: 'audit', kind: 'counted', countChange: 2 }]);
  });

  it('lists a step’s changes up to the limit, and counts the rest', async () => {
    const tables = new Tables({ events: [] }, { events: ['id'] });
    const watch = await watching(tables, ['events'], { ...LIMITS, maxChangesPerStep: 2 });

    tables.set('events', [{ id: 1 }, { id: 2 }, { id: 3 }]);

    expect(await watch.next()).toEqual([
      {
        table: 'events',
        kind: 'rows',
        changes: [
          { change: 'created', key: { id: 1 }, after: { id: 1 } },
          { change: 'created', key: { id: 2 }, after: { id: 2 } },
        ],
        omitted: 1,
      },
    ]);
  });

  it('cuts a text longer than the limit, and says so', async () => {
    const tables = new Tables({ documents: [] }, { documents: ['id'] });
    const watch = await watching(tables, ['documents'], { ...LIMITS, maxText: 4 });

    tables.set('documents', [{ id: 1, content: 'abcdefgh' }]);

    expect(await watch.next()).toEqual([
      { table: 'documents', kind: 'rows', changes: [{ change: 'created', key: { id: 1 }, after: { id: 1, content: 'abcd… (8 characters)' } }], omitted: 0 },
    ]);
  });

  it('gives a date as its ISO text and bytes as their base64, so that the run model holds plain values', async () => {
    const tables = new Tables({ files: [] }, { files: ['id'] });
    const watch = await watching(tables, ['files']);

    tables.set('files', [{ id: 1, at: new Date('2026-10-16T20:00:00.000Z'), data: Buffer.from('hi') }]);

    expect(await watch.next()).toEqual([
      { table: 'files', kind: 'rows', changes: [{ change: 'created', key: { id: 1 }, after: { id: 1, at: '2026-10-16T20:00:00.000Z', data: 'aGk=' } }], omitted: 0 },
    ]);
  });
});
