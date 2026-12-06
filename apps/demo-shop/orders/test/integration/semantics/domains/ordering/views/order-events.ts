import { Systems, topic } from '@semantic-cucumber/system';

export type OrderEvent = { type: 'OrderCancelled'; payload: { orderId: string; customer: string } };

/** What orders announces to the other services on the `orders` topic. */
export const orderEvents = Systems.MessageBus.create({
  name: 'bus:orders',
  topics: { orders: topic<OrderEvent>('orders') },
});
