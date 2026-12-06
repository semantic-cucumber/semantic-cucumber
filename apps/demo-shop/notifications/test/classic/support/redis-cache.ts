import { createClient } from 'redis';

export type CacheEntry = { key: string; value: string };

/** The keys notifications keeps in Redis: what it already mailed, and the stock alerts. */
export class RedisCache {
  private readonly client: ReturnType<typeof createClient>;

  private constructor(client: ReturnType<typeof createClient>) {
    this.client = client;
  }

  static async connect(url: string): Promise<RedisCache> {
    const client = createClient({ url });
    await client.connect();
    return new RedisCache(client);
  }

  async set(key: string, value: string): Promise<void> {
    await this.client.set(key, value);
  }

  async entries(pattern: string): Promise<CacheEntry[]> {
    const keys = (await this.client.keys(pattern)).sort();
    const values = keys.length === 0 ? [] : await this.client.mGet(keys);
    return keys.map((key, index) => ({ key, value: values[index] ?? '' }));
  }

  async deleteMatching(pattern: string): Promise<void> {
    const keys = await this.client.keys(pattern);
    if (keys.length > 0) await this.client.del(keys);
  }

  async close(): Promise<void> {
    await this.client.quit();
  }
}
