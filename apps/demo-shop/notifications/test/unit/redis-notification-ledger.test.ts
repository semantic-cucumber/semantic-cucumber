import { describe, expect, it } from 'vitest';

import type { Mail } from '../../src/notify-customer.ts';
import { RedisNotificationLedger, type RedisCommands } from '../../src/redis-notification-ledger.ts';

const mail: Mail = { to: 'alice@demo-shop.test', template: 'order-confirmed', variables: { orderId: 'o-1', sku: 'mug-blue' } };

function fakeRedis() {
  const values = new Map<string, string>();
  const options: unknown[] = [];
  const redis: RedisCommands = {
    async set(key, value, setOptions) {
      options.push(setOptions);
      if (values.has(key)) return null;
      values.set(key, value);
      return 'OK';
    },
    async del(key) {
      values.delete(key);
    },
  };
  return { redis, values, options };
}

describe('the sent mails, kept in Redis', () => {
  it('keeps one key per notification, holding the recipient, for a week', async () => {
    const { redis, values, options } = fakeRedis();

    expect(await new RedisNotificationLedger(redis).claim(mail)).toBe(true);

    expect([...values]).toEqual([['notified:order-confirmed:o-1', 'alice@demo-shop.test']]);
    expect(options).toEqual([{ NX: true, PX: 604_800_000 }]);
  });

  it('refuses to claim a notification already sent', async () => {
    const ledger = new RedisNotificationLedger(fakeRedis().redis);

    await ledger.claim(mail);

    expect(await ledger.claim(mail)).toBe(false);
  });

  it('forgets a released notification', async () => {
    const { redis, values } = fakeRedis();
    const ledger = new RedisNotificationLedger(redis);

    await ledger.claim(mail);
    await ledger.release(mail);

    expect(values.size).toBe(0);
  });
});
