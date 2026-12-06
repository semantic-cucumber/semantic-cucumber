import { SqlDatabaseSystem, table } from '../../src/core/tables';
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
