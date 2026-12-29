import { afterEach, describe, expect, expectTypeOf, it } from 'vitest';
import { descendantsOf } from '../../src/core/composite';
import { assertNoChange } from '../../src/core/delta';
import { useDrivers, forgetDrivers } from '../../src/drivers/driver-registry';
import { collection, DocumentDatabaseSystem, SqlDatabaseSystem, table, type TableDeclaration } from '../../src/core/tables';
import { SqlDriver } from '../../src/sql/sql.driver';
import { mysqlDialect } from '../../src/sql/clients/sql-dialect';
import type { DocumentDriver } from '../../src/document/document.driver';
import type { Row, SqlClient, SqlValue } from '../../src/sql/clients/sql-client';
import type { Columns } from '../../src/sql/column-names';
import type { ColumnTypes } from '../../src/sql/column-types';
import { forgetCellInstants, useCellInstants } from '../../src/sql/seed-cells';

afterEach(() => forgetDrivers());

function fakeDatabase(rows: Row[]) {
  const queries: string[] = [];

  const client: SqlClient = {
    async query(sql: string): Promise<Row[]> {
      queries.push(sql);
      return [...rows];
    },
    async close(): Promise<void> {},
  };

  const source = SqlDriver.of(client, mysqlDialect);
  useDrivers({ sql: { default: source } });
  return { source, queries };
}

type OrderRow = Row & { id: number; status: string };

/** An order line: identified by the order **and** the product. */
type OrderLineRow = Row & { order_id: string; sku: string; quantity: number };

class OrderDb extends SqlDatabaseSystem.with({
  name: 'db:orders',
  tables: {
    order: table<OrderRow>('orders', { key: 'id' }),
    lines: table<OrderLineRow>('order_lines', { key: ['order_id', 'sku'] }),
    free: table('order_notes'),
  },
}) {}

// A system reads its driver on use, never at construction, or it would throw at import,
// before initSemantics injected the drivers.
describe('the lazy resolution of the driver', () => {
  it('builds without any injected driver', () => {
    forgetDrivers();

    expect(() => OrderDb.create()).not.toThrow();
  });

  it('reads the driver only on the first mark, not at construction', () => {
    forgetDrivers();
    const db = OrderDb.create();

    expect(db.tables.order.created.name).toBe('db:orders.order.created');

    // Synchronous fail-fast: internal callers all `await`, which catches it.
    expect(() => db.tables.order.created.mark()).toThrow(/No database .*db:orders/);
  });

  it('resolves the fingerprint lazily, once the driver is injected', () => {
    forgetDrivers();
    const db = OrderDb.create();
    const table = db.tables.order as { fingerprint?: () => Promise<string> };

    fakeDatabase([{ id: 1 }]);
    expect(typeof table.fingerprint).toBe('function');
  });
});

describe('the declared tables of a system', () => {
  // `key` reads `keyof R`: a keyless typed table used to be refused by the declaration's constraint.
  it('accepts a typed table without a key, and types its rows', () => {
    type EventRow = { order_id: string; event: string };
    const { tables } = SqlDatabaseSystem.create({ name: 'db:audit', tables: { events: table<EventRow>('audit.order_events') } });

    expectTypeOf(tables.events.created.since).returns.resolves.toEqualTypeOf<EventRow[]>();
    expect('updated' in tables.events).toBe(false);
  });

  it('names each facet after the system, the table and the kind', () => {
    fakeDatabase([]);
    const db = OrderDb.create();

    expect(db.tables.order.created.name).toBe('db:orders.order.created');
    expect(db.tables.lines.removed.name).toBe('db:orders.lines.removed');
  });

  // The observation needs it to know two views read one table.
  it('tells the table each view reads, and whether it reads only a slice of it', () => {
    const { tables } = SqlDatabaseSystem.create({
      name: 'db:shipments',
      tables: {
        shipments: table('shipments', { key: 'id' }),
        awaitingLabel: table('shipments', { key: 'id', where: { tracking_number: null } }),
      },
    });

    expect(tables.shipments.storedTable).toEqual({ database: 'db:shipments', instance: 'default', table: 'shipments', sliced: false });
    expect(tables.awaitingLabel.storedTable).toEqual({ database: 'db:shipments', instance: 'default', table: 'shipments', sliced: true });
  });

  // What no view declares is told per database instance of the infra.
  it('tells the database instance a view reads its table in', () => {
    const { tables } = SqlDatabaseSystem.create({ name: 'db:audit', database: 'audit', tables: { events: table('events') } });

    expect(tables.events.storedTable?.instance).toBe('audit');
  });

  it('gives each facet its share of the delta', async () => {
    const rows: Row[] = [{ id: 1, status: 'PLACED' }];
    fakeDatabase(rows);
    const db = OrderDb.create();
    const created = db.tables.order.created;
    const updated = db.tables.order.updated;

    const mark = await created.mark();
    rows[0] = { id: 1, status: 'SHIPPED' };
    rows.push({ id: 2, status: 'PLACED' });

    expect(await created.since(mark)).toEqual([{ id: 2, status: 'PLACED' }]);
    expect(await updated.since(mark)).toEqual([
      { before: { id: 1, status: 'PLACED' }, after: { id: 1, status: 'SHIPPED' } },
    ]);
  });

  // The whole table's delta reads by facet, typed by its rows, without rebuilding a leaf name.
  it('gives the delta of the whole table by facet, typed by its rows', async () => {
    const rows: Row[] = [{ id: 1, status: 'PLACED' }];
    fakeDatabase(rows);
    const order = OrderDb.create().tables.order;

    const mark = await order.mark();
    rows[0] = { id: 1, status: 'SHIPPED' };
    rows.push({ id: 2, status: 'PLACED' });
    const delta = await order.since(mark);

    expectTypeOf(delta.created).toEqualTypeOf<OrderRow[]>();
    expect(delta.created).toEqual([{ id: 2, status: 'PLACED' }]);
    expect(delta.updated).toEqual([{ before: { id: 1, status: 'PLACED' }, after: { id: 1, status: 'SHIPPED' } }]);
    expect(delta.removed).toEqual([]);
    expect(Object.keys(delta.byLeaf)).toEqual(['db:orders.order.created', 'db:orders.order.removed', 'db:orders.order.updated']);
  });

  it('offers no updated part on the delta of a table without a key, at the type as at runtime', async () => {
    fakeDatabase([]);
    const free = OrderDb.create().tables.free;

    const delta = await free.since(await free.mark());

    // @ts-expect-error — without a key, an update cannot be told from a removal and an insertion.
    void delta.updated;
    expect('updated' in delta).toBe(false);
  });

  // Three facets must not make three queries: that would be three instants for a single mark.
  it('reads the table once for simultaneous marks', async () => {
    const { queries } = fakeDatabase([{ id: 1 }]);
    const db = OrderDb.create();

    await Promise.all([
      db.tables.order.created.mark(),
      db.tables.order.updated.mark(),
      db.tables.order.removed.mark(),
    ]);

    expect(queries).toHaveLength(1);
  });

  it('reads again for a later mark', async () => {
    const { queries } = fakeDatabase([{ id: 1 }]);
    const db = OrderDb.create();

    await db.tables.order.created.mark();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await db.tables.order.created.mark();

    expect(queries).toHaveLength(2);
  });

  // Without a key, "the same row" is undefined: an update is a removal then a creation, and the facet does not exist.
  it('offers "updated" only when a key is declared', () => {
    fakeDatabase([]);
    const db = OrderDb.create();

    expect('updated' in db.tables.order).toBe(true);
    expect('updated' in db.tables.lines).toBe(true);
    // Absent at runtime as at the type: an always empty facet would pass a sentence asserting an update.
    expect('updated' in db.tables.free).toBe(false);
  });

  it('is never a journal: a state costs a query', () => {
    fakeDatabase([]);
    const db = OrderDb.create();

    expect(db.tables.order.created.form).toBe('state');
  });
});

describe('a view declared in one object', () => {
  it('reads the database instance it names, never an engine', async () => {
    const audit = fakeDatabase([{ order_id: 'o-1', event: 'PLACED' }]);
    useDrivers({ sql: { audit: audit.source } });
    const db = SqlDatabaseSystem.create({ name: 'db:audit', database: 'audit', tables: { events: table('order_events') } });

    await db.tables.events.mark();

    expect(audit.queries).toEqual(['SELECT * FROM `order_events`']);
  });

  it('reaches its driver from its behaviour, for the gestures a scenario prepares', async () => {
    const { queries } = fakeDatabase([]);
    class OrdersDb extends SqlDatabaseSystem.with({ name: 'db:orders', tables: { orders: table('orders') } }) {
      reset(): Promise<void> {
        return this.driver.deleteAll('orders');
      }
    }

    await OrdersDb.create().reset();

    expect(queries).toEqual(['DELETE FROM `orders`']);
  });

  it('declares documents as collections, read from the document database', async () => {
    const documents = [{ sku: 'p1', product: { warehouse_id: 'W-1' } }];
    const mongo = { table: () => ({ name: 'mongo:products' }) } as unknown as DocumentDriver;
    useDrivers({ document: { default: mongo } });
    type ProductDocument = { sku: string; product: { warehouse_id: string } };

    const products = DocumentDatabaseSystem.create({
      name: 'db:products',
      collections: { product: collection<ProductDocument>('products', { key: 'sku' }) },
    });

    expect(products.collections.product.updated.name).toBe('db:products.product.updated');
    expectTypeOf(products.collections.product.created.since).returns.resolves.toEqualTypeOf<ProductDocument[]>();
    void documents;
  });

  it('refuses a view of rows on a database of documents, at first use', () => {
    useDrivers({ document: { default: {} as DocumentDriver } });
    const db = OrderDb.create();

    expect(() => db.tables.order.created.mark()).toThrow(
      /holds documents, but the view "db:orders" reads rows/,
    );
  });
});

describe('an identity declared over several columns', () => {
  type OrderLine = Row & { order_id: string; sku: string; quantity: number };

  it('tells apart two rows the first column confuses', async () => {
    const entries: Row[] = [
      { order_id: 'o1', sku: 'SKU-MUG', quantity: 1 },
      { order_id: 'o1', sku: 'SKU-TEE', quantity: 1 },
    ];
    const { source } = fakeDatabase(entries);
    const lines = source.table<OrderLine>('order_lines', {}, [
      'order_id',
      'sku',
    ]);

    const mark = await lines.mark();
    entries[0] = { order_id: 'o1', sku: 'SKU-MUG', quantity: 2 };

    const delta = await lines.since(mark);

    expect(delta.created).toEqual([]);
    expect(delta.removed).toEqual([]);
    expect(delta.updated).toEqual([
      {
        before: { order_id: 'o1', sku: 'SKU-MUG', quantity: 1 },
        after: { order_id: 'o1', sku: 'SKU-MUG', quantity: 2 },
      },
    ]);
  });

  // ('a', 'bc') and ('ab', 'c') would give the same identity by concatenation: a false pairing nothing would report.
  it('does not equate two keys that concatenation would confuse', async () => {
    const entries: Row[] = [{ order_id: 'a', sku: 'bc', quantity: 1 }];
    const { source } = fakeDatabase(entries);
    const lines = source.table<OrderLine>('order_lines', {}, [
      'order_id',
      'sku',
    ]);

    const mark = await lines.mark();
    entries[0] = { order_id: 'ab', sku: 'c', quantity: 1 };

    const delta = await lines.since(mark);

    expect(delta.updated).toEqual([]);
    expect(delta.created).toHaveLength(1);
    expect(delta.removed).toHaveLength(1);
  });
});

describe('the declared table, taken as a whole', () => {
  it('returns what its three facets return, under their names', async () => {
    const rows: Row[] = [{ id: 1, status: 'PLACED' }, { id: 2, status: 'PLACED' }];
    fakeDatabase(rows);
    const db = OrderDb.create();

    const mark = await db.tables.order.mark();
    rows[0] = { id: 1, status: 'SHIPPED' };
    rows.splice(1, 1);
    rows.push({ id: 3, status: 'PLACED' });

    expect(await db.tables.order.since(mark)).toEqual({
      byLeaf: {
        'db:orders.order.created': [{ id: 3, status: 'PLACED' }],
        'db:orders.order.removed': [{ id: 2, status: 'PLACED' }],
        'db:orders.order.updated': [
          { before: { id: 1, status: 'PLACED' }, after: { id: 1, status: 'SHIPPED' } },
        ],
      },
    });
  });

  // "Nothing moves" is not "nothing is created", which the `created` facet alone cannot say.
  it('lets none() cover the three kinds at once', async () => {
    const rows: Row[] = [{ id: 1, status: 'PLACED' }];
    fakeDatabase(rows);
    const db = OrderDb.create();

    const mark = await db.tables.order.mark();
    rows[0] = { id: 1, status: 'SHIPPED' };

    const onWhole = await db.tables.order.since(mark);
    const onCreations = await db.tables.order.created.since(mark);

    expect(() => assertNoChange(onWhole)).toThrow();
    expect(() => assertNoChange(onCreations)).not.toThrow();
  });

  // The whole/parts relation is declared: the observation takes a single mark, and asserting the whole covers its
  // facets.
  it('declares its facets as its leaves', () => {
    fakeDatabase([]);
    const db = OrderDb.create();

    expect(descendantsOf(db.tables.order).map((leaf) => leaf.name)).toEqual([
      'db:orders.order.created',
      'db:orders.order.removed',
      'db:orders.order.updated',
    ]);
    expect(descendantsOf(db.tables.free).map((leaf) => leaf.name)).toEqual([
      'db:orders.free.created',
      'db:orders.free.removed',
    ]);
  });

  it('is never a journal, and neither are its facets', () => {
    fakeDatabase([]);

    expect(OrderDb.create().tables.order.form).toBe('state');
  });
});

describe('a table declared with its columns', () => {
  type StockEntry = Row & { warehouseId: string; binCode: string | null; supplierId: string };

  const stockColumns = { warehouseId: 'warehouse_id', binCode: 'bin_code', supplierId: 'supplier_id' } as const;

  it('gives its facets entries named in properties', async () => {
    fakeDatabase([{ warehouse_id: 'W1', bin_code: 'BIN', supplier_id: 'S1' }]);
    const db = SqlDatabaseSystem.create({
      name: 'db:shop',
      tables: { stock: table<StockEntry>('stock_entry', { key: 'warehouseId', columns: stockColumns }) },
    });

    const delta = await db.tables.stock.created.since([]);

    expect(delta).toEqual([{ warehouseId: 'W1', binCode: 'BIN', supplierId: 'S1' }]);
    expectTypeOf(db.tables.stock.created.since).returns.resolves.toEqualTypeOf<StockEntry[]>();
  });

  it('filters on the column of the property its where names', async () => {
    const { queries } = fakeDatabase([]);
    const db = SqlDatabaseSystem.create({
      name: 'db:shop',
      tables: { stock: table<StockEntry>('stock_entry', { where: { supplierId: 'S1' }, columns: stockColumns }) },
    });

    await db.tables.stock.mark();

    expect(queries).toEqual(['SELECT * FROM `stock_entry` WHERE `supplier_id` = ?']);
  });

  it('inserts entries into their columns, one row each', async () => {
    const { queries } = fakeDatabase([]);
    const db = SqlDatabaseSystem.create({
      name: 'db:shop',
      tables: { stock: table<StockEntry>('stock_entry', { key: 'warehouseId', columns: stockColumns }) },
    });

    await db.tables.stock.insert([
      { warehouseId: 'W1', binCode: 'BIN1', supplierId: 'S1' },
      { warehouseId: 'W2', binCode: 'BIN2', supplierId: 'S1' },
    ]);

    expect(queries).toEqual([
      'INSERT INTO `stock_entry` (`warehouse_id`, `bin_code`, `supplier_id`) VALUES (?, ?, ?)',
      'INSERT INTO `stock_entry` (`warehouse_id`, `bin_code`, `supplier_id`) VALUES (?, ?, ?)',
    ]);
  });

  it('inserts a single entry, leaving the columns it omits to the database', async () => {
    const { queries } = fakeDatabase([]);
    const db = SqlDatabaseSystem.create({ name: 'db:orders', tables: { order: table<OrderRow>('orders', { key: 'id' }) } });

    await db.tables.order.insert({ status: 'PLACED' });

    expect(queries).toEqual(['INSERT INTO `orders` (`status`) VALUES (?)']);
  });

  // The driver's raw error named neither the table nor the column.
  it('refuses an undefined property before any query, naming table, column and property', async () => {
    const { queries } = fakeDatabase([]);
    const db = SqlDatabaseSystem.create({
      name: 'db:shop',
      tables: { stock: table<StockEntry>('stock_entry', { key: 'warehouseId', columns: stockColumns }) },
    });

    await expect(
      db.tables.stock.insert([
        { warehouseId: 'W1', binCode: 'BIN1', supplierId: 'S1' },
        { warehouseId: 'W2', binCode: 'BIN2', supplierId: undefined },
      ]),
    ).rejects.toThrow('stock_entry.insert: the property "supplierId" (column supplier_id) is undefined');
    expect(queries).toEqual([]);
  });

  // Written in properties, the table reads back in properties — the testeur retranslated by hand.
  it('reads its rows as they stand, named in properties', async () => {
    fakeDatabase([{ warehouse_id: 'W1', bin_code: 'BIN', supplier_id: 'S1' }]);
    const db = SqlDatabaseSystem.create({
      name: 'db:shop',
      tables: { stock: table<StockEntry>('stock_entry', { key: 'warehouseId', columns: stockColumns }) },
    });

    const rows = await db.tables.stock.rows();

    expect(rows).toEqual([{ warehouseId: 'W1', binCode: 'BIN', supplierId: 'S1' }]);
    expectTypeOf(rows).toEqualTypeOf<StockEntry[]>();
  });

  it('filters its rows on the columns of the properties named, within the declared where', async () => {
    const { queries } = fakeDatabase([]);
    const db = SqlDatabaseSystem.create({
      name: 'db:shop',
      tables: { stock: table<StockEntry>('stock_entry', { where: { supplierId: 'S1' }, columns: stockColumns }) },
    });

    await db.tables.stock.rows({ warehouseId: 'W1' });

    expect(queries).toEqual(['SELECT * FROM `stock_entry` WHERE `supplier_id` = ? AND `warehouse_id` = ?']);
  });

  it('refuses at compile time a filter on a property the row does not have', () => {
    type Session = { sessionId: string; action: string; data: { owner: string } };
    fakeDatabase([]);
    const db = SqlDatabaseSystem.create({ name: 'db:shop', tables: { session: table<Session>('session') } });

    void db.tables.session.rows({ sessionId: 's1', 'data.owner': 'Alice' });
    // @ts-expect-error — a typo in a property name would filter on a column that does not exist.
    void db.tables.session.rows({ sesionId: 's1' });
  });

  it('refuses an undefined value in a filter, which would read nothing without a word', async () => {
    const missing = undefined as string | undefined;
    fakeDatabase([]);
    const db = SqlDatabaseSystem.create({ name: 'db:shop', tables: { stock: table<{ sku: string }>('stock_entry') } });

    expect(() => table<{ sku: string }>('stock_entry', { where: { sku: missing } })).toThrow('stock_entry: the filter on "sku" is undefined. Give it a value, or null for an empty column.');
    await expect(db.tables.stock.rows({ sku: missing })).rejects.toThrow('stock_entry: the filter on "sku" is undefined.');
  });

  it('refuses to insert through a slice the type does not see, without sending a query', async () => {
    const declaration: TableDeclaration = table('shipments', { where: { state: 'held' } });
    const { queries } = fakeDatabase([]);
    const db = SqlDatabaseSystem.create({ name: 'db:shipments', tables: { held: declaration } });

    await expect(db.tables.held.insert({ id: 1 })).rejects.toThrow(
      'db:shipments.held.insert: this table is a slice of shipments, declared with where. Declare the whole table to insert into it.',
    );
    expect(queries).toEqual([]);
  });

  it('inserts into a collection through the document driver', async () => {
    const inserted: unknown[] = [];
    const mongo = { insert: async (collection: string, document: unknown) => void inserted.push([collection, document]) };
    useDrivers({ document: { default: mongo as unknown as DocumentDriver } });
    const products = DocumentDatabaseSystem.create({
      name: 'db:products',
      collections: { product: collection<Row & { sku: string }>('products', { columns: { sku: 'product_sku' } }) },
    });

    await products.collections.product.insert({ sku: 'p1' });

    expect(inserted).toEqual([['products', { product_sku: 'p1' }]]);
  });
});

// A seed reads its DataTable as a Then does, each cell by the type of its column.
describe('a seed from a DataTable', () => {
  type StockLevelRow = { id: string; quantity: number; notified: boolean; payload: unknown; date: number; created_at: Date; label: string };

  function catalogDatabase(columnTypes: Readonly<Record<string, string>>) {
    const writes: { sql: string; params: readonly unknown[] }[] = [];
    const client: SqlClient = {
      async query(sql: string, params: readonly SqlValue[]): Promise<Row[]> {
        if (sql.includes('information_schema')) {
          return Object.entries(columnTypes).map(([column_name, column_type]) => ({ column_name, column_type }));
        }
        writes.push({ sql, params });
        return [];
      },
      async close(): Promise<void> {},
    };
    useDrivers({ sql: { default: SqlDriver.of(client, mysqlDialect) } });
    return writes;
  }

  const STOCK_COLUMNS = {
    id: 'varchar(36)',
    quantity: 'int',
    notified: 'tinyint(1)',
    payload: 'json',
    date: 'bigint',
    created_at: 'datetime(3)',
    label: 'varchar(255)',
  };

  const dataTable = (hashes: Record<string, string>[]) => ({ hashes: () => hashes });

  afterEach(() => forgetCellInstants());

  function stockDb(options: { types?: ColumnTypes<StockLevelRow>; columns?: Columns<StockLevelRow> } = {}) {
    return SqlDatabaseSystem.create({ name: 'db:stock', tables: { stock: table<StockLevelRow>('stock', { key: 'id', ...options }) } });
  }

  it('writes each cell as the type of its column reads it', async () => {
    const writes = catalogDatabase(STOCK_COLUMNS);

    await stockDb().tables.stock.insert(
      dataTable([{ id: '007', quantity: '2', notified: 'true', payload: '{"level":"high"}', label: '' }]),
    );

    expect(writes).toEqual([
      {
        sql: 'INSERT INTO `stock` (`id`, `quantity`, `notified`, `payload`, `label`) VALUES (?, ?, ?, ?, ?)',
        params: ['007', 2, true, '{"level":"high"}', ''],
      },
    ]);
  });

  it('writes <null> as NULL, whatever the type of the column', async () => {
    const writes = catalogDatabase(STOCK_COLUMNS);

    await stockDb().tables.stock.insert(dataTable([{ id: 'a1', quantity: '<null>', label: '<null>' }]));

    expect(writes[0]?.params).toEqual(['a1', null, null]);
  });

  it('writes an instant under a date column as a date, and under an integer column as epoch milliseconds', async () => {
    const scenarioNow = new Date('2026-10-24T10:00:00.000Z');
    useCellInstants((cell) => (cell === '3 days ago' ? new Date(scenarioNow.getTime() - 3 * 86_400_000) : undefined));
    const writes = catalogDatabase(STOCK_COLUMNS);

    await stockDb().tables.stock.insert(dataTable([{ id: 'a1', date: '3 days ago', created_at: '3 days ago' }]));

    expect(writes[0]?.params).toEqual(['a1', Date.parse('2026-10-21T10:00:00.000Z'), new Date('2026-10-21T10:00:00.000Z')]);
  });

  it('reads the properties through their declared columns', async () => {
    const writes = catalogDatabase({ stock_id: 'varchar(36)', level: 'int' });
    const db = SqlDatabaseSystem.create({
      name: 'db:stock',
      tables: { stock: table<{ id: string; quantity: number }>('stock', { columns: { id: 'stock_id', quantity: 'level' } }) },
    });

    await db.tables.stock.insert(dataTable([{ id: 'a1', quantity: '3' }]));

    expect(writes).toEqual([{ sql: 'INSERT INTO `stock` (`stock_id`, `level`) VALUES (?, ?)', params: ['a1', 3] }]);
  });

  it('fills what the DataTable does not say with the defaults, the cells winning', async () => {
    const writes = catalogDatabase(STOCK_COLUMNS);

    await stockDb().tables.stock.insert(dataTable([{ id: 'a1', quantity: '4' }]), {
      defaults: (entry) => ({ quantity: 0, label: `stock ${entry.id}` }),
    });

    expect(writes).toEqual([
      { sql: 'INSERT INTO `stock` (`quantity`, `label`, `id`) VALUES (?, ?, ?)', params: [4, 'stock a1', 'a1'] },
    ]);
  });

  // A row may describe one entity projected into several systems: a header this table does not hold is another's.
  it('leaves out a header the table has no column for, writing the others', async () => {
    const writes = catalogDatabase(STOCK_COLUMNS);

    await stockDb().tables.stock.insert(dataTable([{ id: 'a1', quantity: '2', shelfLabel: 'Aisle 3' }]));

    expect(writes).toEqual([{ sql: 'INSERT INTO `stock` (`id`, `quantity`) VALUES (?, ?)', params: ['a1', 2] }]);
  });

  it('refuses a DataTable none of whose headers is a column of the table, before writing any row', async () => {
    const writes = catalogDatabase(STOCK_COLUMNS);

    await expect(stockDb().tables.stock.insert(dataTable([{ quantiy: '2', shelfLabel: 'Aisle 3' }]))).rejects.toThrow(
      'stock.insert: none of "quantiy", "shelfLabel" is a column of stock. Its columns: id, quantity, notified, payload, date, created_at, label.',
    );
    expect(writes).toEqual([]);
  });

  // The catalog says which columns exist; a declared type only says how to read one.
  it('leaves out a header whose type is declared but that the table has no column for', async () => {
    const writes = catalogDatabase({ id: 'varchar(36)' });

    await stockDb({ types: { label: 'string' } }).tables.stock.insert(dataTable([{ id: 'a1', label: 'x' }]));

    expect(writes[0]?.params).toEqual(['a1']);
  });

  it('refuses a cell its column cannot hold, naming the column and the cell', async () => {
    catalogDatabase(STOCK_COLUMNS);

    await expect(stockDb().tables.stock.insert(dataTable([{ id: 'a1', quantity: 'high' }]))).rejects.toThrow(
      'stock.quantity: the cell "high" cannot be written to a number column',
    );
    await expect(stockDb().tables.stock.insert(dataTable([{ id: 'a1', notified: 'yes' }]))).rejects.toThrow(
      'write true or false',
    );
    await expect(stockDb().tables.stock.insert(dataTable([{ id: 'a1', quantity: '' }]))).rejects.toThrow(
      'an empty cell is text; write <null> for NULL',
    );
  });

  it('reads the types declared on the table before the catalog', async () => {
    const writes = catalogDatabase({ id: 'varchar(36)', label: 'int' });

    await stockDb({ types: { label: 'string' } }).tables.stock.insert(dataTable([{ id: 'a1', label: '0017' }]));

    expect(writes[0]?.params).toEqual(['a1', '0017']);
  });

  // Guessing a type from the cell would read "007" as 7, a falsified identifier without a word.
  it('writes, on an engine that does not tell its columns, the headers whose types the table declares', async () => {
    const writes: (readonly unknown[])[] = [];
    const client: SqlClient = { query: async (_sql, params) => (writes.push(params), []), close: async () => {} };
    const { catalog: _none, fingerprint: _hash, ...withoutCatalog } = mysqlDialect;
    useDrivers({ sql: { default: SqlDriver.of(client, withoutCatalog) } });

    await expect(stockDb().tables.stock.insert(dataTable([{ id: '007', quantity: '2' }]))).rejects.toThrow(
      'stock.insert: the engine does not tell its columns, and the table declares none of "id", "quantity". ' +
        "Declare the types of those it holds: table('stock', { types: { id: 'string', quantity: 'string' } })",
    );

    await stockDb({ types: { id: 'string', quantity: 'number' } }).tables.stock.insert(dataTable([{ id: '007', quantity: '2', shelfLabel: 'Aisle 3' }]));
    expect(writes).toEqual([['007', 2]]);
  });

  it('reads the catalog once per table', async () => {
    let catalogReads = 0;
    const client: SqlClient = {
      async query(sql: string): Promise<Row[]> {
        if (!sql.includes('information_schema')) return [];
        catalogReads += 1;
        return [{ column_name: 'id', column_type: 'varchar(36)' }];
      },
      async close(): Promise<void> {},
    };
    useDrivers({ sql: { default: SqlDriver.of(client, mysqlDialect) } });

    await stockDb().tables.stock.insert(dataTable([{ id: 'a1' }]));
    await stockDb().tables.stock.insert(dataTable([{ id: 'a2' }]));

    expect(catalogReads).toBe(1);
  });
});
