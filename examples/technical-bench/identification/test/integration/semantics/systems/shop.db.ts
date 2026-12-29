import { Systems, table } from '@semantic-cucumber/system';

export type LineRow = { id: string; sku: string; quantity: number };

class ShopDb extends Systems.SqlDatabase.with({
  name: 'db:shop',
  tables: {
    orders: table<LineRow>('orders', { key: 'id' }),
    cartLines: table<LineRow>('cart_lines', { key: 'id' }),
  },
}) {
  async orderedSkus(): Promise<string[]> {
    return (await this.tables.orders.rows()).map(({ sku }) => sku);
  }

  async skusInCart(): Promise<string[]> {
    return (await this.tables.cartLines.rows()).map(({ sku }) => sku);
  }

  // Built on the spot, in no part of the view: what the run must refuse to check.
  ordersKeptAside() {
    return this.driver.table<LineRow>('orders', undefined, 'id');
  }

  async reset(): Promise<void> {
    await this.driver.deleteAll('orders');
    await this.driver.deleteAll('cart_lines');
  }
}

export const shopDb = ShopDb.create();
