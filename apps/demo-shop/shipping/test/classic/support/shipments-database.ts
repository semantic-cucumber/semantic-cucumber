import { createPool, type Pool, type RowDataPacket } from 'mysql2/promise';

export type ShipmentRow = {
  id: string;
  order_id: string;
  customer: string;
  status: string;
  address_line: string | null;
  postal_code: string | null;
  city: string | null;
  tracking_number: string | null;
};

export type NewShipment = { id: string; orderId: string; customer: string; status: string; city: string; trackingNumber?: string };

export class ShipmentsDatabase {
  private readonly pool: Pool;

  constructor(databaseUrl: string) {
    this.pool = createPool(databaseUrl);
  }

  async deleteAllShipments(): Promise<void> {
    await this.query('DELETE FROM shipments');
  }

  async holds(shipment: NewShipment): Promise<void> {
    await this.query(
      'INSERT INTO shipments (id, order_id, customer, status, address_line, postal_code, city, tracking_number) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [shipment.id, shipment.orderId, shipment.customer, shipment.status, '1 rue de la Paix', '75002', shipment.city, shipment.trackingNumber ?? null],
    );
  }

  readShipments(): Promise<ShipmentRow[]> {
    return this.query<ShipmentRow>(
      'SELECT id, order_id, customer, status, address_line, postal_code, city, tracking_number FROM shipments ORDER BY id',
    );
  }

  close(): Promise<void> {
    return this.pool.end();
  }

  private async query<Row>(statement: string, parameters: unknown[] = []): Promise<Row[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(statement, parameters);
    return rows as Row[];
  }
}
