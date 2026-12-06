import type { Pool, RowDataPacket } from 'mysql2/promise';

import { packagingOf, type StoredOrder, toOrder } from './order-packaging.ts';
import type { IdempotentOrders, OrderHiding, OrderHistory, OrderLookup } from './order-transitions.ts';
import type { Order, OrderStatus, OrderStore } from './place-order.ts';

const ORDER_COLUMNS = 'id, customer, sku, quantity, status, unit_price AS unitPrice, packaging';

export class MySqlOrderStore implements OrderStore, OrderLookup, OrderHiding, OrderHistory, IdempotentOrders {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async insert(order: Order): Promise<void> {
    await this.pool.execute(
      'INSERT INTO orders (id, customer, sku, quantity, status, unit_price, packaging, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [order.id, order.customer, order.sku, order.quantity, order.status, order.unitPrice, packagingOf(order), order.idempotencyKey ?? null],
    );
    await this.audit(order.id, order.status);
  }

  async find(orderId: string): Promise<Order | undefined> {
    const [rows] = await this.pool.execute<RowDataPacket[]>(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = ?`, [orderId]);
    const row = rows[0] as StoredOrder | undefined;
    return row === undefined ? undefined : toOrder(row);
  }

  async findByIdempotencyKey(customer: string, key: string): Promise<Order | undefined> {
    const [rows] = await this.pool.execute<RowDataPacket[]>(
      `SELECT ${ORDER_COLUMNS} FROM orders WHERE customer = ? AND idempotency_key = ?`,
      [customer, key],
    );
    const row = rows[0] as StoredOrder | undefined;
    return row === undefined ? undefined : toOrder(row);
  }

  async shownOrdersOf(customer: string): Promise<Order[]> {
    const [rows] = await this.pool.execute<RowDataPacket[]>(
      `SELECT ${ORDER_COLUMNS} FROM orders WHERE customer = ? AND visibility = 'SHOWN' ORDER BY placed_at DESC, id`,
      [customer],
    );
    return (rows as StoredOrder[]).map(toOrder);
  }

  async updateStatus(orderId: string, status: OrderStatus): Promise<void> {
    await this.pool.execute('UPDATE orders SET status = ? WHERE id = ?', [status, orderId]);
    await this.audit(orderId, status);
  }

  async hide(orderId: string): Promise<void> {
    await this.pool.execute("UPDATE orders SET visibility = 'HIDDEN' WHERE id = ?", [orderId]);
  }

  private async audit(orderId: string, event: OrderStatus): Promise<void> {
    await this.pool.execute('INSERT INTO audit.order_events (order_id, event) VALUES (?, ?)', [orderId, event]);
  }
}
