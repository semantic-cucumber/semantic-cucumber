import { Messages } from '@semantic-cucumber/cucumber';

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

export const orderShipped = Messages.create<Shipment>({ topic: 'shipping', name: 'OrderShipped' });
export const orderDelivered = Messages.create<Delivery>({ topic: 'shipping', name: 'OrderDelivered' });
