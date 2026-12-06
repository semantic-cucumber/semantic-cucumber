/**
 * What the live channel pushes about a parcel, as notifications relays it from shipping. The names on the wire are
 * the channel's own, not shipping's bus events: a push named like the bus event would link the storefront to
 * shipping directly in the cross-service map, skipping the relay.
 */
export type ParcelNews =
  | { readonly kind: 'shipped'; readonly orderId: string; readonly trackingNumber: string }
  | { readonly kind: 'delivered'; readonly orderId: string };

export const LIVE_PATH = '/live';

// A browser cannot set a header on a WebSocket: the customer's token goes as the protocol offered after `bearer`.
export function liveProtocolsOf(token: string): string[] {
  return ['bearer', token];
}

export function parcelNewsOf(data: unknown): ParcelNews | null {
  if (typeof data !== 'string') return null;
  let frame: unknown;
  try {
    frame = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof frame !== 'object' || frame === null) return null;
  const { type, orderId, trackingNumber } = frame as Record<string, unknown>;
  if (typeof orderId !== 'string') return null;
  if (type === 'orderShipped' && typeof trackingNumber === 'string') return { kind: 'shipped', orderId, trackingNumber };
  if (type === 'orderDelivered') return { kind: 'delivered', orderId };
  return null;
}

/** The toast, and the line added to the order's tracking. */
export function parcelNewsText(news: ParcelNews): string {
  return news.kind === 'shipped'
    ? `Order ${news.orderId} has shipped (tracking ${news.trackingNumber})`
    : `Order ${news.orderId} has been delivered`;
}

export interface LiveSocket {
  readonly readyState: number;
  addEventListener(type: 'message', listener: (event: { readonly data: unknown }) => void): void;
  addEventListener(type: 'open', listener: () => void): void;
  send(data: string): void;
  close(): void;
}

const SOCKET_OPEN = 1;

/** The channel of the customer signed in: another customer signing in in the same tab gets a channel of their own. */
export class LiveChannel {
  private socket?: LiveSocket;
  private openedWith?: string;
  private readonly muted = new Set<string>();

  constructor(
    private readonly openSocket: (token: string) => LiveSocket,
    private readonly onNews: (news: ParcelNews) => void,
  ) {}

  connect(token: string | null): void {
    if (token !== null && token === this.openedWith) return;
    this.socket?.close();
    this.socket = undefined;
    this.openedWith = undefined;
    this.muted.clear();
    if (token === null) return;

    this.openedWith = token;
    this.socket = this.openSocket(token);
    this.socket.addEventListener('message', (event) => {
      const news = parcelNewsOf(event.data);
      if (news !== null && !this.muted.has(news.orderId)) this.onNews(news);
    });
  }

  /** Asks notifications to stop telling about an order; news of it already on its way is dropped. */
  mute(orderId: string): void {
    const socket = this.socket;
    if (socket === undefined) return;
    this.muted.add(orderId);
    const frame = JSON.stringify({ type: 'mute', orderId });
    // A socket still connecting refuses to send: the request waits for it.
    if (socket.readyState === SOCKET_OPEN) socket.send(frame);
    else socket.addEventListener('open', () => socket.send(frame));
  }

  isMuted(orderId: string): boolean {
    return this.muted.has(orderId);
  }
}
