import { pushMessage, retrying, Systems } from '@semantic-cucumber/system';

/** The customer whose live channel the suite keeps open: their parcels' news reaches it, nobody else's. */
export const LIVE_CUSTOMER = 'grace@demo-shop.test';

export interface ShippedNews {
  readonly orderId: string;
  readonly trackingNumber: string;
}

export interface DeliveredNews {
  readonly orderId: string;
}

export interface MutedNews {
  readonly orderId: string;
}

/** What the open channel hears, one message per kind of news, and what Grace asks of it. */
class LiveChannel extends Systems.PushChannel.with({
  name: 'push:live',
  messages: {
    orderShipped: pushMessage<ShippedNews>('orderShipped'),
    orderDelivered: pushMessage<DeliveredNews>('orderDelivered'),
    muted: pushMessage<MutedNews>('muted'),
  },
}) {
  // News consumed before the server holds the mute would still be told: the answer marks that moment.
  async mute(orderId: string): Promise<void> {
    const before = await this.messages.muted.mark();
    await this.driver.send('mute', { orderId });
    await retrying(async () => {
      const answers = await this.messages.muted.since(before);
      if (!answers.some((answer) => answer.orderId === orderId)) throw new Error(`The live channel did not answer the mute of ${orderId}.`);
    }, 5_000);
  }
}

export const liveChannel = LiveChannel.create();
