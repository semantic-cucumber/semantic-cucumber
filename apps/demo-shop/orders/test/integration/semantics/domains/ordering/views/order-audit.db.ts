import { Systems, table } from '@semantic-cucumber/system';

export type OrderEventRow = { order_id: string; event: string };

/**
 * The audit trail orders keeps beside its tables, read through the same connection: another
 * base on MySQL, a schema on Postgres — the qualified name reads the same on both.
 */
class OrderAuditDb extends Systems.SqlDatabase.with({
  name: 'db:audit',
  tables: {
    events: table<OrderEventRow>('audit.order_events'),
  },
}) {
  reset(): Promise<void> {
    return this.driver.deleteAll('audit.order_events');
  }
}

export const orderAuditDb = OrderAuditDb.create();
