import { signal } from './core';
import { toaster } from './toaster';
import { LIVE_PATH, LiveChannel, liveProtocolsOf, parcelNewsText, type ParcelNews } from '../../common/src/live';

const scheme = location.protocol === 'https:' ? 'wss' : 'ws';

/**
 * The live channel, kept for the whole visit: news of a parcel reaches the customer as a toast wherever they are in
 * the app. notifications opens it for the customer's token.
 */
export const liveTracking = {
  news: signal<readonly ParcelNews[]>([]),

  channel: new LiveChannel(
    (token) => new WebSocket(`${scheme}://${location.host}${LIVE_PATH}`, liveProtocolsOf(token)),
    (news) => {
      liveTracking.news.update((current) => [...current, news]);
      toaster.info(parcelNewsText(news));
    },
  ),

  connect(token: string | null): void {
    this.channel.connect(token);
  },

  mute(orderId: string): void {
    this.channel.mute(orderId);
  },

  isMuted(orderId: string): boolean {
    return this.channel.isMuted(orderId);
  },
};
