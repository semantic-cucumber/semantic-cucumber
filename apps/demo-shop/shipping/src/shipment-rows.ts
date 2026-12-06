import type { Shipment, ShipmentStatus } from './shipment.ts';

export const SHIPMENT_COLUMNS = 'id, order_id, customer, status, address_line, postal_code, city, tracking_number';

export function shipmentOfRow(row: Record<string, unknown>): Shipment {
  return {
    id: String(row['id']),
    orderId: String(row['order_id']),
    customer: String(row['customer']),
    status: row['status'] as ShipmentStatus,
    address:
      row['address_line'] === null
        ? null
        : { line: String(row['address_line']), postalCode: String(row['postal_code']), city: String(row['city']) },
    trackingNumber: row['tracking_number'] === null ? null : String(row['tracking_number']),
  };
}

/** The values of a shipment in the order of `SHIPMENT_COLUMNS`. */
export function rowValuesOf(shipment: Shipment): (string | null)[] {
  return [
    shipment.id,
    shipment.orderId,
    shipment.customer,
    shipment.status,
    shipment.address?.line ?? null,
    shipment.address?.postalCode ?? null,
    shipment.address?.city ?? null,
    shipment.trackingNumber,
  ];
}
