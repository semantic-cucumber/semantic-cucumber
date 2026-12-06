import { notificationKey, type Mail, type NotificationLedger } from './notify-customer.ts';

// Long enough to outlive any redelivery, short enough not to keep every order forever.
const REMEMBERED_FOR_MS = 7 * 24 * 60 * 60 * 1000;

/** What the ledger uses of a node-redis client. */
export interface RedisCommands {
  set(key: string, value: string, options: { NX: true; PX: number }): Promise<string | null>;
  del(key: string): Promise<unknown>;
}

/** The sent mails, kept in Redis: one key per notification, holding the recipient. */
export class RedisNotificationLedger implements NotificationLedger {
  private readonly redis: RedisCommands;

  constructor(redis: RedisCommands) {
    this.redis = redis;
  }

  async claim(mail: Mail): Promise<boolean> {
    const reply = await this.redis.set(notificationKey(mail), mail.to, { NX: true, PX: REMEMBERED_FOR_MS });
    return reply === 'OK';
  }

  async release(mail: Mail): Promise<void> {
    await this.redis.del(notificationKey(mail));
  }
}
