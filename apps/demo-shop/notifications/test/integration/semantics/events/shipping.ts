import { Events } from '@semantic-cucumber/cucumber';

/** An order handed over to the carrier, as shipping announces it. */
export interface Shipment {
  orderId: string;
  customer: string;
  trackingNumber: string;
}

/** A parcel the carrier delivered, as shipping announces it. */
export interface Delivery {
  orderId: string;
  customer: string;
}

export const orderShipped = Events.message<Shipment>({ topic: 'shipping', event: 'OrderShipped' });
export const orderDelivered = Events.message<Delivery>({ topic: 'shipping', event: 'OrderDelivered' });
