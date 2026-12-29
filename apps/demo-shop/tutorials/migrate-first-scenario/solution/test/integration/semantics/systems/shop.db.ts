import { Systems, table } from '@semantic-cucumber/system';

export type OrdersRow = { id: string; customer: string; sku: string; quantity: number; status: string };

class ShopDb extends Systems.SqlDatabase.with({
  name: 'db:shop',
  tables: {
    orders: table<OrdersRow>('orders'),
  },
}) {}

export const shopDb = ShopDb.create();
