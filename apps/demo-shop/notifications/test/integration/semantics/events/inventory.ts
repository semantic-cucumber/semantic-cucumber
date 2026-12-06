import { Events } from '@semantic-cucumber/cucumber';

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

export const orderConfirmed = Events.message<OrderConfirmation>({ topic: 'inventory', event: 'OrderConfirmed' });
export const stockShortage = Events.message<StockShortage>({ topic: 'inventory', event: 'StockShortage' });
export const stockReplenished = Events.message<Replenishment>({ topic: 'inventory', event: 'StockReplenished' });
