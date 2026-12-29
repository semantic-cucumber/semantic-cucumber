import { collection, SqlDatabaseSystem, table, type TableGroup } from '../../src/core/tables';
import type { Row } from '../../src/sql/clients/sql-client';

/**
 * Compiled, never run: a `@ts-expect-error` that stops being true becomes an error itself, so `npm run typecheck`
 * catches any loosening.
 *
 * Without a key, "the same row" is undefined, so an update cannot be expressed. An `updated` facet that existed
 * anyway would always be empty, and a sentence asserting it would always pass.
 */
type OrderRow = Row & { id: number; status: string };
type OrderLineRow = Row & { order_id: string; sku: string; quantity: number };

class OrderDb extends SqlDatabaseSystem.with({
  name: 'db:orders',
  tables: {
    order: table<OrderRow>('orders', { key: 'id' }),
    lines: table<OrderLineRow>('order_lines', { key: ['order_id', 'sku'] }),
    free: table('order_notes'),
  },
}) {}

declare const db: OrderDb;

db.tables.order.created;
db.tables.order.updated;
db.tables.order.removed;

// A two-column key is a key: all three facets exist.
db.tables.lines.created;
db.tables.lines.updated;

db.tables.free.created;
db.tables.free.removed;
// @ts-expect-error — no key declared: an update cannot be expressed.
db.tables.free.updated;

// The row type reaches the facet.
const created: Promise<OrderRow[]> = db.tables.order.created.since([]);
void created;

// A view declared without its name or its tables does not compile.
// @ts-expect-error — no name.
SqlDatabaseSystem.with({ tables: {} });
// @ts-expect-error — no tables.
SqlDatabaseSystem.with({ name: 'db:x' });

// A filter names the properties of the row, each with a value of its column, or null.
type Shipment = { id: number; tracking: string | null; state: 'sent' | 'held'; sentAt: Date; detail: { carrier: string } };
table<Shipment>('shipments', { key: 'id', where: { tracking: null, state: 'sent', 'detail.carrier': 'ups' } });
collection<Shipment>('shipments', { key: 'id', where: { id: 1 } });
// Without a row type, any column is free, whatever else the declaration says.
table('notes', { where: { anything: 'x' } });
table('notes', { columns: { sku: 'product_sku' }, where: { anything: 'x' } });
table('notes', { types: { sku: 'string' }, where: { anything: 'x' } });

// @ts-expect-error — no such column.
table<Shipment>('shipments', { where: { traking: null } });
// @ts-expect-error — a text where the column holds a number.
table<Shipment>('shipments', { where: { id: 'one' } });
// @ts-expect-error — not one of the values of the column.
table<Shipment>('shipments', { where: { state: 'lost' } });
// @ts-expect-error — a path follows an object column, not a number.
table<Shipment>('shipments', { where: { 'id.part': 'x' } });
// @ts-expect-error — nor a date.
table<Shipment>('shipments', { where: { 'sentAt.year': 'x' } });
// @ts-expect-error — no such column in a collection either.
collection<Shipment>('shipments', { where: { traking: null } });

declare const shipments: TableGroup<{ all: ReturnType<typeof table<Shipment>> }>;
void shipments.all.rows({ state: 'held', 'detail.carrier': 'ups' });
// @ts-expect-error — a text where the column holds a number.
void shipments.all.rows({ id: 'one' });


// A row that is one of several shapes filters on the properties of any of them.
type Entry = { kind: 'debit'; debtor: string } | { kind: 'credit'; creditor: string };
table<Entry>('entries', { where: { kind: 'debit', debtor: 'ada' } });
table<Entry>('entries', { where: { kind: 'credit', creditor: 'bob' } });
// @ts-expect-error — a property of no shape.
table<Entry>('entries', { where: { lender: 'ada' } });

table<{ size: bigint }>('files', { where: { size: 12n } });
table<{ size: bigint }>('files', { where: { size: 12 } });

// A slice is read and checked, never written: a row inserted through it could miss its filter.
class SlicedDb extends SqlDatabaseSystem.with({
  name: 'db:shipments',
  tables: {
    all: table<Shipment>('shipments', { key: 'id' }),
    held: table<Shipment>('shipments', { key: 'id', where: { state: 'held' } }),
    unkeyed: table<Shipment>('shipments', { where: { state: 'held' } }),
    documents: collection('shipments', { where: { state: 'held' } }),
    written: { table: 'shipments', where: { state: 'held' } },
  },
}) {}
declare const slicedDb: SlicedDb;
void slicedDb.tables.all.insert({ id: 1 });
void slicedDb.tables.held.rows();
slicedDb.tables.held.updated;
// @ts-expect-error — a slice with a key.
void slicedDb.tables.held.insert({ id: 1 });
// @ts-expect-error — a slice without one.
void slicedDb.tables.unkeyed.insert({ id: 1 });
// @ts-expect-error — a slice of a collection.
void slicedDb.tables.documents.insert({ id: 1 });
// @ts-expect-error — a slice written as a plain object.
void slicedDb.tables.written.insert({ id: 1 });

// Without a row type, a slice declared with columns or types is a slice all the same.
class UntypedSlicedDb extends SqlDatabaseSystem.with({
  name: 'db:shipments',
  tables: {
    typed: table('shipments', { types: { id: 'number' }, where: { state: 'held' } }),
    renamed: table('shipments', { key: 'id', columns: { state: 'st' }, where: { id: 'x' } }),
  },
}) {}
declare const untypedDb: UntypedSlicedDb;
// @ts-expect-error — declared with types.
void untypedDb.tables.typed.insert({ id: 1 });
// @ts-expect-error — declared with columns, filtered on a property they do not name.
void untypedDb.tables.renamed.insert({ id: 1 });

