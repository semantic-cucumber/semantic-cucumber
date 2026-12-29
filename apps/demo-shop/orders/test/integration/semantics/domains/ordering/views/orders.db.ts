import { Systems, table } from '@semantic-cucumber/system';

export type OrderRow = {
  id: string;
  customer: string;
  sku: string;
  quantity: number;
  status: 'PLACED' | 'CONFIRMED' | 'AWAITING_STOCK' | 'CANCELLED' | 'REFUNDED';
  unit_price: number;
  visibility: 'SHOWN' | 'HIDDEN';
  packaging: 'PLAIN' | 'GIFT_WRAPPED';
  idempotency_key: string | null;
  placed_at: string;
};

class OrdersDb extends Systems.SqlDatabase.with({
  name: 'db:orders',
  tables: {
    orders: table<OrderRow>('orders', { key: 'id' }),
  },
}) {
  reset(): Promise<void> {
    return this.driver.deleteAll('orders');
  }
}

export const ordersDb = OrdersDb.create();
