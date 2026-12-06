import type { StockAlert, StockAlertStore } from './stock-alerts.ts';

/** What the store uses of a node-redis client. */
export interface AlertRedisCommands {
  set(key: string, value: string): Promise<unknown>;
  get(key: string): Promise<string | null>;
  del(key: string): Promise<unknown>;
  scan(cursor: string, options: { MATCH: string; COUNT: number }): Promise<{ cursor: string; keys: string[] }>;
}

/** One plain key per alert, `stock-alert:<sku>:<id>`, holding it: a product's alerts are found by their prefix. */
export class RedisStockAlertStore implements StockAlertStore {
  private readonly redis: AlertRedisCommands;

  constructor(redis: AlertRedisCommands) {
    this.redis = redis;
  }

  async add(alert: StockAlert): Promise<void> {
    await this.redis.set(`stock-alert:${alert.sku}:${alert.id}`, JSON.stringify(alert));
  }

  async remove(alertId: string): Promise<boolean> {
    const [key] = await this.keysMatching(`stock-alert:*:${alertId}`);
    if (key === undefined) return false;
    await this.redis.del(key);
    return true;
  }

  async alertsOn(sku: string): Promise<StockAlert[]> {
    const stored = await Promise.all((await this.keysMatching(`stock-alert:${sku}:*`)).map((key) => this.redis.get(key)));
    return stored.flatMap((alert) => (alert === null ? [] : [JSON.parse(alert) as StockAlert]));
  }

  private async keysMatching(pattern: string): Promise<string[]> {
    const found = new Set<string>();
    let cursor = '0';
    do {
      const page = await this.redis.scan(cursor, { MATCH: pattern, COUNT: 100 });
      // SCAN may return a key twice across pages.
      for (const key of page.keys) found.add(key);
      cursor = page.cursor;
    } while (cursor !== '0');
    return [...found].sort();
  }
}
