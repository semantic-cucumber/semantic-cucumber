import { cacheKeys, Systems, type KeyEntry } from '@semantic-cucumber/system';

/** A stock alert as notifications keeps it, under `stock-alert:<sku>:<id>`. */
export interface StoredAlert {
  id: string;
  sku: string;
  email: string;
  categoryDeals: boolean;
}

export type AlertEntry = KeyEntry<string>;

export class StockAlerts extends Systems.Cache.with({
  name: 'cache:stock-alerts',
  keys: {
    alerts: cacheKeys<string>('stock-alert:*'),
  },
}) {
  /** An alert already asked for, as notifications records one. */
  async holds(alert: StoredAlert): Promise<void> {
    await this.driver.set(`stock-alert:${alert.sku}:${alert.id}`, JSON.stringify(alert));
  }

  reset(): Promise<void> {
    return this.driver.deleteAll('stock-alert:*');
  }
}

export const stockAlerts = StockAlerts.create();
