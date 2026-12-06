import type { Pool } from 'pg';

import { packagingOf, type StoredOrder, toOrder } from './order-packaging.ts';
import type { IdempotentOrders, OrderHiding, OrderHistory, OrderLookup } from './order-transitions.ts';
import type { Order, OrderStatus, OrderStore } from './place-order.ts';

const ORDER_COLUMNS = 'id, customer, sku, quantity, status, unit_price AS "unitPrice", packaging';

export class PostgresOrderStore implements OrderStore, OrderLookup, OrderHiding, OrderHistory, IdempotentOrders {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async insert(order: Order): Promise<void> {
    await this.pool.query(
      'INSERT INTO orders (id, customer, sku, quantity, status, unit_price, packaging, idempotency_key) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [order.id, order.customer, order.sku, order.quantity, order.status, order.unitPrice, packagingOf(order), order.idempotencyKey ?? null],
    );
    await this.audit(order.id, order.status);
  }

  async find(orderId: string): Promise<Order | undefined> {
    const result = await this.pool.query<StoredOrder>(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = $1`, [orderId]);
    const row = result.rows[0];
    return row === undefined ? undefined : toOrder(row);
  }

  async findByIdempotencyKey(customer: string, key: string): Promise<Order | undefined> {
    const result = await this.pool.query<StoredOrder>(`SELECT ${ORDER_COLUMNS} FROM orders WHERE customer = $1 AND idempotency_key = $2`, [
      customer,
      key,
    ]);
    const row = result.rows[0];
    return row === undefined ? undefined : toOrder(row);
  }

  async shownOrdersOf(customer: string): Promise<Order[]> {
    const result = await this.pool.query<StoredOrder>(
      `SELECT ${ORDER_COLUMNS} FROM orders WHERE customer = $1 AND visibility = 'SHOWN' ORDER BY placed_at DESC, id`,
      [customer],
    );
    return result.rows.map(toOrder);
  }

  async updateStatus(orderId: string, status: OrderStatus): Promise<void> {
    await this.pool.query('UPDATE orders SET status = $1 WHERE id = $2', [status, orderId]);
    await this.audit(orderId, status);
  }

  async hide(orderId: string): Promise<void> {
    await this.pool.query("UPDATE orders SET visibility = 'HIDDEN' WHERE id = $1", [orderId]);
  }

  // `audit` is a schema of the same database here, where MySQL makes it a database of
  // the same server: the qualified name reads the same on both engines.
  private async audit(orderId: string, event: OrderStatus): Promise<void> {
    await this.pool.query('INSERT INTO audit.order_events (order_id, event) VALUES ($1, $2)', [orderId, event]);
  }
}
