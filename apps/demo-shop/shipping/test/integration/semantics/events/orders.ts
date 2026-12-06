import { Events } from '@semantic-cucumber/cucumber';

/** An order its customer or support cancelled, as orders announces it. */
export interface OrderCancellation {
  orderId: string;
  customer: string;
}

export const orderCancelled = Events.message<OrderCancellation>({ topic: 'orders', event: 'OrderCancelled' });
