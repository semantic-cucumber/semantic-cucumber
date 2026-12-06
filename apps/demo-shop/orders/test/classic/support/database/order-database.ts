import { createPool, type Pool, type RowDataPacket } from 'mysql2/promise';

export type SqlRow = Record<string, unknown>;

export interface OrderRow {
  readonly id: string;
  readonly customer: string;
  readonly sku: string;
  readonly quantity: number;
  readonly status: string;
  readonly unitPrice: number;
  readonly visibility: string;
  readonly packaging: string;
}

/** The columns a scenario sets on an order it arranges, by their name in the table; the others take defaults. */
export interface OrderSeed {
  readonly id: string;
  readonly customer: string;
  readonly status: string;
  readonly quantity?: number;
  readonly visibility?: string;
  readonly placed_at?: string;
  readonly idempotency_key?: string;
}

/** Everything orders persists, frozen at one instant: compared before and after an action. */
export interface OrdersSnapshot {
  readonly orders: readonly SqlRow[];
  readonly auditTrail: readonly SqlRow[];
}

const DEFAULT_SEED = { sku: 'mug-blue', quantity: 1, unit_price: 1290 } as const;

const ORDER_COLUMNS = 'id, customer, sku, quantity, status, unit_price AS unitPrice, visibility, packaging';

/** The orders tables, read and written directly by the suite to arrange and check what the service persisted. */
export class OrderDatabase {
  private readonly pool: Pool;

  constructor(databaseUrl: string) {
    this.pool = createPool(databaseUrl);
  }

  async clear(): Promise<void> {
    await this.query('DELETE FROM orders');
    await this.query('DELETE FROM audit.order_events');
  }

  async insert(seed: OrderSeed): Promise<void> {
    // A column the scenario leaves blank keeps the table's default rather than being written as NULL.
    const columns = Object.entries({ ...DEFAULT_SEED, ...seed }).filter(([, value]) => value !== undefined);
    const names = columns.map(([name]) => name).join(', ');
    const placeholders = columns.map(() => '?').join(', ');
    await this.query(`INSERT INTO orders (${names}) VALUES (${placeholders})`, columns.map(([, value]) => value));
  }

  async allOrders(): Promise<OrderRow[]> {
    return this.query<OrderRow>(`SELECT ${ORDER_COLUMNS} FROM orders ORDER BY id`);
  }

  async find(orderId: string): Promise<OrderRow | undefined> {
    const [row] = await this.query<OrderRow>(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = ?`, [orderId]);
    return row;
  }

  async auditEventsOf(orderId: string): Promise<string[]> {
    const rows = await this.query('SELECT event FROM audit.order_events WHERE order_id = ?', [orderId]);
    return rows.map((row) => row['event'] as string);
  }

  async snapshot(): Promise<OrdersSnapshot> {
    return {
      orders: await this.query('SELECT * FROM orders ORDER BY id'),
      auditTrail: await this.query('SELECT order_id, event FROM audit.order_events ORDER BY order_id, event'),
    };
  }

  close(): Promise<void> {
    return this.pool.end();
  }

  private async query<Row = SqlRow>(sql: string, parameters: unknown[] = []): Promise<Row[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(sql, parameters);
    return rows as Row[];
  }
}

