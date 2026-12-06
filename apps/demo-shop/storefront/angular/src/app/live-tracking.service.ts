import { Injectable, inject, signal } from '@angular/core';
import { LIVE_PATH, LiveChannel, liveProtocolsOf, parcelNewsText, type ParcelNews } from '../../../common/src/live';
import { Toaster } from './toaster.service';

/**
 * The live channel, kept for the whole visit: news of a parcel reaches the customer as a toast wherever they are in
 * the app. notifications opens it for the customer's token.
 */
@Injectable({ providedIn: 'root' })
export class LiveTracking {
  private readonly toaster = inject(Toaster);
  private readonly received = signal<readonly ParcelNews[]>([]);
  private readonly channel = new LiveChannel(
    (token) => {
      const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
      return new WebSocket(`${scheme}://${location.host}${LIVE_PATH}`, liveProtocolsOf(token));
    },
    (news) => {
      this.received.update((current) => [...current, news]);
      this.toaster.info(parcelNewsText(news));
    },
  );

  readonly news = this.received.asReadonly();

  connect(token: string | null): void {
    this.channel.connect(token);
  }

  mute(orderId: string): void {
    this.channel.mute(orderId);
  }

  isMuted(orderId: string): boolean {
    return this.channel.isMuted(orderId);
  }
}
