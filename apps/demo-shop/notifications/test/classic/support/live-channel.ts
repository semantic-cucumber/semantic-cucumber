import { signToken } from '../../../../shared/src/tokens.ts';

export type LiveFrame = { type: string; orderId: string; trackingNumber?: string };

/** A customer's live channel, kept open for the whole run: what notifications pushes to it is collected. */
export class LiveChannelListener {
  readonly received: LiveFrame[] = [];
  // The server's answers to a request are not news of a parcel.
  private readonly answers: LiveFrame[] = [];
  private readonly url: string;
  private readonly token: string;
  private socket?: WebSocket;

  constructor(url: string, customer: string, authSecret: string) {
    this.url = url;
    this.token = signToken({ kind: 'customer', sub: customer }, authSecret);
  }

  // A browser cannot set a header on a WebSocket: the token travels as the sub-protocol.
  open(): Promise<void> {
    const socket = new WebSocket(this.url, ['bearer', this.token]);
    this.socket = socket;
    socket.addEventListener('message', (event) => {
      const frame = JSON.parse(String(event.data)) as LiveFrame;
      (frame.type === 'muted' ? this.answers : this.received).push(frame);
    });
    return new Promise((resolve, reject) => {
      socket.addEventListener('open', () => resolve(), { once: true });
      socket.addEventListener('error', () => reject(new Error(`The live channel ${this.url} refused the connection.`)), { once: true });
    });
  }

  // News consumed before the server holds the mute would still be told: its answer marks that moment.
  async mute(orderId: string): Promise<void> {
    const answered = () => this.answers.some((frame) => frame.orderId === orderId);
    this.socket?.send(JSON.stringify({ type: 'mute', orderId }));
    const deadline = Date.now() + 5_000;
    while (!answered()) {
      if (Date.now() > deadline) throw new Error(`The live channel did not answer the mute of ${orderId}.`);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  clear(): void {
    this.received.length = 0;
    this.answers.length = 0;
  }

  close(): void {
    this.socket?.close();
  }
}
