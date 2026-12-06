import type { OrderStatus } from './orders-api';
import type { ShipmentStatus } from './shipping-api';

const ORDER_LABELS: Record<OrderStatus, string> = {
  PLACED: 'Placed',
  CONFIRMED: 'Confirmed',
  AWAITING_STOCK: 'Awaiting stock',
  CANCELLED: 'Cancelled',
  REFUNDED: 'Refunded',
};

const SHIPMENT_LABELS: Record<ShipmentStatus, string> = {
  TO_PREPARE: 'Being prepared',
  AWAITING_ADDRESS: 'Waiting for the address',
  MISSING_ADDRESS: 'No delivery address',
  HANDED_OVER: 'Handed over to the carrier',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export function orderStatusLabel(status: OrderStatus): string {
  return ORDER_LABELS[status] ?? status;
}

export function shipmentStatusLabel(status: ShipmentStatus): string {
  return SHIPMENT_LABELS[status] ?? status;
}

/** What the order page says while shipping has no parcel for the order yet. */
export const NOT_SHIPPED_YET = 'Not shipped yet';
