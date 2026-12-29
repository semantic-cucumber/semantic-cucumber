import { Systems, table } from '@semantic-cucumber/system';

export type ShipmentRow = {
  id: string;
  order_id: string;
  customer: string;
  status: 'TO_PREPARE' | 'AWAITING_ADDRESS' | 'MISSING_ADDRESS' | 'HANDED_OVER' | 'DELIVERED' | 'CANCELLED';
  address_line: string | null;
  postal_code: string | null;
  city: string | null;
  tracking_number: string | null;
};

class ShipmentsDb extends Systems.SqlDatabase.with({
  name: 'db:shipments',
  tables: {
    shipments: table<ShipmentRow>('shipments', { key: 'id' }),
    // A parcel the carrier has not labelled yet: its tracking number is still empty.
    awaitingLabel: table<ShipmentRow>('shipments', { key: 'id', where: { tracking_number: null } }),
  },
}) {
  async holds(shipment: { id: string; orderId: string; customer: string; status: ShipmentRow['status']; city: string; trackingNumber?: string }): Promise<void> {
    await this.tables.shipments.insert({
      id: shipment.id,
      order_id: shipment.orderId,
      customer: shipment.customer,
      status: shipment.status,
      address_line: '1 rue de la Paix',
      postal_code: '75002',
      city: shipment.city,
      tracking_number: shipment.trackingNumber ?? null,
    });
  }

  reset(): Promise<void> {
    return this.driver.deleteAll('shipments');
  }
}

export const shipmentsDb = ShipmentsDb.create();
