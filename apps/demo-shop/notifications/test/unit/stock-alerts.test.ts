import { describe, expect, it } from 'vitest';

import type { Mail } from '../../src/notify-customer.ts';
import { RedisStockAlertStore, type AlertRedisCommands } from '../../src/redis-stock-alert-store.ts';
import { mailAlertsOn, parseStockAlert, replenishedSkuOf, type StockAlert } from '../../src/stock-alerts.ts';

function fakeRedis() {
  const values = new Map<string, string>();
  const redis: AlertRedisCommands = {
    async set(key, value) {
      values.set(key, value);
    },
    async get(key) {
      return values.get(key) ?? null;
    },
    async del(key) {
      values.delete(key);
    },
    async scan(_cursor, { MATCH }) {
      const pattern = new RegExp(`^${MATCH.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
      return { cursor: '0', keys: [...values.keys()].filter((key) => pattern.test(key)) };
    },
  };
  return { redis, values };
}

const alert = (id: string, sku = 'mug-red'): StockAlert => ({ id, sku, email: `${id}@demo-shop.test`, categoryDeals: false });

describe('reading a stock alert', () => {
  it('takes a product, a trimmed e-mail, and no deals unless asked', () => {
    expect(parseStockAlert({ sku: 'mug-red', email: ' bob@demo-shop.test ' })).toEqual({ sku: 'mug-red', email: 'bob@demo-shop.test', categoryDeals: false });
  });

  it.each([
    ['no product', { email: 'bob@demo-shop.test' }],
    ['no e-mail', { sku: 'mug-red' }],
    ['an e-mail that is not one', { sku: 'mug-red', email: 'bob' }],
    ['deals that are not a yes or a no', { sku: 'mug-red', email: 'bob@demo-shop.test', categoryDeals: 'yes' }],
  ])('refuses %s', (_label, body) => {
    expect(parseStockAlert(body)).toHaveProperty('error');
  });
});

describe('the stock alerts, kept in Redis', () => {
  it('keeps each alert under its product and its id, and lists the alerts of a product', async () => {
    const { redis, values } = fakeRedis();
    const store = new RedisStockAlertStore(redis);
    await store.add(alert('al-1'));
    await store.add(alert('al-2'));
    await store.add(alert('al-3', 'mug-blue'));

    expect(JSON.parse(values.get('stock-alert:mug-red:al-1')!)).toEqual(alert('al-1'));
    expect((await store.alertsOn('mug-red')).map((found) => found.id)).toEqual(['al-1', 'al-2']);
  });

  it('removes an alert by its id alone, and knows no alert it does not hold', async () => {
    const { redis, values } = fakeRedis();
    const store = new RedisStockAlertStore(redis);
    await store.add(alert('al-1'));

    expect(await store.remove('al-1')).toBe(true);
    expect(values.has('stock-alert:mug-red:al-1')).toBe(false);
    expect(await store.alertsOn('mug-red')).toEqual([]);
    expect(await store.remove('al-1')).toBe(false);
  });
});

describe('a product back in stock', () => {
  it('mails everyone waiting for it, then forgets their alerts', async () => {
    const { redis } = fakeRedis();
    const store = new RedisStockAlertStore(redis);
    await store.add(alert('al-1'));
    await store.add(alert('al-2', 'mug-blue'));
    const sent: Mail[] = [];

    await mailAlertsOn('mug-red', store, { send: async (mail) => void sent.push(mail) });

    expect(sent).toEqual([{ to: 'al-1@demo-shop.test', template: 'back-in-stock', variables: { sku: 'mug-red' } }]);
    expect(await store.alertsOn('mug-red')).toEqual([]);
    expect(await store.alertsOn('mug-blue')).toHaveLength(1);
  });

  it('keeps the alert whose mail failed, for the next announcement', async () => {
    const { redis } = fakeRedis();
    const store = new RedisStockAlertStore(redis);
    await store.add(alert('al-1'));

    await expect(mailAlertsOn('mug-red', store, { send: async () => { throw new Error('down'); } })).rejects.toThrow('down');
    expect(await store.alertsOn('mug-red')).toHaveLength(1);
  });

  it('is read from what inventory announces, nothing else', () => {
    expect(replenishedSkuOf(JSON.stringify({ type: 'StockReplenished', payload: { sku: 'mug-red', available: 5 } }))).toBe('mug-red');
    expect(replenishedSkuOf(JSON.stringify({ type: 'OrderConfirmed', payload: { sku: 'mug-red' } }))).toBeUndefined();
    expect(replenishedSkuOf('not json')).toBeUndefined();
  });
});
