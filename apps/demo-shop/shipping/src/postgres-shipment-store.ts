import type { Pool } from 'pg';

import { rowValuesOf, SHIPMENT_COLUMNS, shipmentOfRow } from './shipment-rows.ts';
import type { Shipment, ShipmentStore } from './shipment.ts';

export class PostgresShipmentStore implements ShipmentStore {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async insert(shipment: Shipment): Promise<void> {
    await this.pool.query(`INSERT INTO shipments (${SHIPMENT_COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, rowValuesOf(shipment));
  }

  findById(shipmentId: string): Promise<Shipment | undefined> {
    return this.findOne('id', shipmentId);
  }

  findByOrder(orderId: string): Promise<Shipment | undefined> {
    return this.findOne('order_id', orderId);
  }

  findByTrackingNumber(trackingNumber: string): Promise<Shipment | undefined> {
    return this.findOne('tracking_number', trackingNumber);
  }

  async update(shipment: Shipment): Promise<void> {
    const [, , , status, line, postalCode, city, trackingNumber] = rowValuesOf(shipment);
    await this.pool.query(
      'UPDATE shipments SET status = $1, address_line = $2, postal_code = $3, city = $4, tracking_number = $5 WHERE id = $6',
      [status, line, postalCode, city, trackingNumber, shipment.id],
    );
  }

  private async findOne(column: 'id' | 'order_id' | 'tracking_number', value: string): Promise<Shipment | undefined> {
    const result = await this.pool.query(`SELECT ${SHIPMENT_COLUMNS} FROM shipments WHERE ${column} = $1`, [value]);
    return result.rows[0] === undefined ? undefined : shipmentOfRow(result.rows[0]);
  }
}
