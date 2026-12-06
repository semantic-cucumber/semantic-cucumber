import type { Pool, RowDataPacket } from 'mysql2/promise';

import { rowValuesOf, SHIPMENT_COLUMNS, shipmentOfRow } from './shipment-rows.ts';
import type { Shipment, ShipmentStore } from './shipment.ts';

export class MySqlShipmentStore implements ShipmentStore {
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async insert(shipment: Shipment): Promise<void> {
    await this.pool.execute(`INSERT INTO shipments (${SHIPMENT_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, rowValuesOf(shipment));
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
    await this.pool.execute(
      'UPDATE shipments SET status = ?, address_line = ?, postal_code = ?, city = ?, tracking_number = ? WHERE id = ?',
      [status, line, postalCode, city, trackingNumber, shipment.id],
    );
  }

  private async findOne(column: 'id' | 'order_id' | 'tracking_number', value: string): Promise<Shipment | undefined> {
    const [rows] = await this.pool.execute<RowDataPacket[]>(`SELECT ${SHIPMENT_COLUMNS} FROM shipments WHERE ${column} = ?`, [value]);
    return rows[0] === undefined ? undefined : shipmentOfRow(rows[0]);
  }
}
