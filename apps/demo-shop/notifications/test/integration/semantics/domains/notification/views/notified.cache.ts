import { cacheKeys, Systems, type KeyEntry } from '@semantic-cucumber/system';

/** A notification notifications remembers having sent: `notified:<template>:<orderId>` → the recipient. */
export type NotifiedEntry = KeyEntry<string>;

const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export class NotifiedMails extends Systems.Cache.with({
  name: 'cache:notified',
  keys: {
    notified: cacheKeys<string>('notified:*'),
  },
}) {
  /** Records the mail as already sent, as notifications would have after sending it. */
  remember(template: string, orderId: string, customer: string): Promise<void> {
    return this.driver.set(`notified:${template}:${orderId}`, customer, { ttlMs: ONE_WEEK_MS });
  }

  reset(): Promise<void> {
    return this.driver.deleteAll('notified:*');
  }
}

export const notifiedMails = NotifiedMails.create();
