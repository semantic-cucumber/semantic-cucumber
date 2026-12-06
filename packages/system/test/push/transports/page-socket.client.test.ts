import { describe, expect, it } from 'vitest';
import { pageSocketClient } from '../../../src/push/transports/page-socket.client';
import type { PushedMessage } from '../../../src/push/push-client';
import type { WebSocketRouteHandle } from '../../../src/browser/browser-api.driver';

/** The socket of the page as the interception hands it over: what the page sends, what the suite pushes. */
function interceptedSocket() {
  const pushed: string[] = [];
  const listeners: ((frame: string) => void)[] = [];
  const handle: WebSocketRouteHandle = {
    send: async (frame) => {
      pushed.push(frame);
    },
    onMessage: (listener) => {
      listeners.push(listener);
    },
  };
  return { handle, pushed, pageSends: (frame: string) => listeners.forEach((listener) => listener(frame)) };
}

async function collecting(client: ReturnType<typeof pageSocketClient>): Promise<PushedMessage[]> {
  const collected: PushedMessage[] = [];
  await client.open((message) => collected.push(message));
  return collected;
}

describe('the socket of the page, observed', () => {
  it('collects each frame the page sends, named by its type field, the rest its body', async () => {
    const { handle, pageSends } = interceptedSocket();
    const collected = await collecting(pageSocketClient(handle));

    pageSends(JSON.stringify({ type: 'subscribe', room: 'order-1' }));

    expect(collected).toEqual([{ subject: 'subscribe', body: { room: 'order-1' } }]);
  });

  it('reads the subject where the page puts it, a field or a codec, and skips a frame no convention reads', async () => {
    const byField = interceptedSocket();
    const fieldCollected = await collecting(pageSocketClient(byField.handle, { subjectField: 'event' }));
    byField.pageSends(JSON.stringify({ event: 'ack', id: 3 }));
    byField.pageSends('ping');

    const byCodec = interceptedSocket();
    const codecCollected = await collecting(
      pageSocketClient(byCodec.handle, { codec: { read: (frame) => (frame === 'ping' ? { subject: 'ping', body: null } : undefined), write: (subject) => subject } }),
    );
    byCodec.pageSends('ping');

    expect(fieldCollected).toEqual([{ subject: 'ack', body: { id: 3 } }]);
    expect(codecCollected).toEqual([{ subject: 'ping', body: null }]);
  });

  it('ignores what the page sent before the observation opened', async () => {
    const { handle, pageSends } = interceptedSocket();
    const client = pageSocketClient(handle);
    pageSends(JSON.stringify({ type: 'subscribe', room: 'early' }));

    expect(await collecting(client)).toEqual([]);
  });

  it('pushes to the page what a view sends, written by the same convention', async () => {
    const { handle, pushed } = interceptedSocket();
    const client = pageSocketClient(handle);

    await client.send?.('orderShipped', { orderId: 'order-1' });

    expect(pushed).toEqual([JSON.stringify({ type: 'orderShipped', orderId: 'order-1' })]);
  });

  // 139: the library ends the connection with each scenario, while the socket stays the page's.
  it('listens to the socket of the page once however often it is opened, each message to the last opening', async () => {
    const { handle, pageSends } = interceptedSocket();
    const client = pageSocketClient(handle);
    const first = await collecting(client);
    await client.close();
    const second = await collecting(client);

    pageSends(JSON.stringify({ type: 'mute', orderId: 'o-1' }));

    expect(first).toEqual([]);
    expect(second).toEqual([{ subject: 'mute', body: { orderId: 'o-1' } }]);
  });
});
