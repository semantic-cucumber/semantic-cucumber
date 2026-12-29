import { Messages } from '@semantic-cucumber/cucumber';

/** An order whose stock inventory reserved, as inventory announces it. */
export interface OrderConfirmation {
  orderId: string;
  customer: string;
  sku: string;
  quantity: number;
}

/** An order inventory could not serve, as inventory announces it. */
export interface StockShortage {
  orderId: string;
  customer: string;
  sku: string;
  requested: number;
  available: number;
}

/** A product back in stock, as inventory announces it. */
export interface Replenishment {
  sku: string;
  available: number;
}

export const orderConfirmed = Messages.create<OrderConfirmation>({ topic: 'inventory', name: 'OrderConfirmed' });
export const stockShortage = Messages.create<StockShortage>({ topic: 'inventory', name: 'StockShortage' });
export const stockReplenished = Messages.create<Replenishment>({ topic: 'inventory', name: 'StockReplenished' });
