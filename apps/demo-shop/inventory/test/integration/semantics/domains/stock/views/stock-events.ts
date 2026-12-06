import { Systems, topic } from '@semantic-cucumber/system';

export type StockEvent =
  | { type: 'OrderConfirmed'; payload: { orderId: string; customer: string; sku: string; quantity: number } }
  | {
      type: 'StockShortage';
      payload: { orderId: string; customer: string; sku: string; requested: number; available: number };
    }
  | { type: 'StockReplenished'; payload: { sku: string; available: number } };

/** What inventory announces to the other services on the `inventory` topic. */
export const stockEvents = Systems.MessageBus.create({
  name: 'bus:inventory',
  topics: { inventory: topic<StockEvent>('inventory') },
});
