import { Messages } from '@semantic-cucumber/cucumber';

/** An order whose stock inventory reserved, as inventory announces it. */
export interface OrderConfirmation {
  orderId: string;
  customer: string;
  sku: string;
  quantity: number;
}

export const orderConfirmed = Messages.create<OrderConfirmation>({ topic: 'inventory', name: 'OrderConfirmed' });
