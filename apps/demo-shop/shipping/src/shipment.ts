export type ShipmentStatus = 'TO_PREPARE' | 'AWAITING_ADDRESS' | 'MISSING_ADDRESS' | 'HANDED_OVER' | 'DELIVERED' | 'CANCELLED';

export interface DeliveryAddress {
  readonly line: string;
  readonly postalCode: string;
  readonly city: string;
}

export interface Shipment {
  readonly id: string;
  readonly orderId: string;
  /** The customer's e-mail, as the order events name them. */
  readonly customer: string;
  readonly status: ShipmentStatus;
  readonly address: DeliveryAddress | null;
  readonly trackingNumber: string | null;
}

export type ShippingEvent =
  | { readonly type: 'OrderShipped'; readonly payload: { readonly orderId: string; readonly customer: string; readonly trackingNumber: string } }
  | { readonly type: 'OrderDelivered'; readonly payload: { readonly orderId: string; readonly customer: string } };

export interface ShippingEventPublisher {
  publish(event: ShippingEvent): Promise<void>;
}

export interface ShipmentStore {
  insert(shipment: Shipment): Promise<void>;
  findById(shipmentId: string): Promise<Shipment | undefined>;
  findByOrder(orderId: string): Promise<Shipment | undefined>;
  findByTrackingNumber(trackingNumber: string): Promise<Shipment | undefined>;
  /** Writes the status, the address and the tracking number the shipment now has. */
  update(shipment: Shipment): Promise<void>;
}

/** customers, as shipping asks it where to deliver. Throws when it cannot answer. */
export interface AddressBook {
  defaultAddressOf(customer: string): Promise<DeliveryAddress | undefined>;
}

/** The carrier answers that it does not deliver where the parcel goes: an answer, not a failure. */
export class DestinationNotServedError extends Error {
  constructor(city: string) {
    super(`the carrier does not deliver to ${city}`);
  }
}

/** The carrier the parcels are handed over to. Throws `DestinationNotServedError` for a city it does not serve, anything else when it cannot answer. */
export interface Carrier {
  createLabel(shipment: Shipment): Promise<string>;
}
