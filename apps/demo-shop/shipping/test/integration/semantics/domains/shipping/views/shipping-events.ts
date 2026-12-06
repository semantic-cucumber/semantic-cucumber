import { Systems, topic } from '@semantic-cucumber/system';

export type ShippingEvent =
  | { type: 'OrderShipped'; payload: { orderId: string; customer: string; trackingNumber: string } }
  | { type: 'OrderDelivered'; payload: { orderId: string; customer: string } };

/** What shipping announces to the other services on the `shipping` topic. */
export const shippingEvents = Systems.MessageBus.create({
  name: 'bus:shipping',
  topics: { shipping: topic<ShippingEvent>('shipping') },
});
