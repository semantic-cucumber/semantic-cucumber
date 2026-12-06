import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { signToken } from '../../../shared/src/tokens.ts';
import { LiveAudience } from '../../src/live-channel.ts';
import { io as connectSocketIo, type Socket } from 'socket.io-client';

import { liveEvents, openLiveChannel, openLiveSocketIo } from '../../src/live-server.ts';

const secret = 'test-secret';
const aliceToken = signToken({ kind: 'customer', sub: 'alice@demo-shop.test' }, secret);

let server: Server;
let audience: LiveAudience;
let address: string;

beforeEach(async () => {
  audience = new LiveAudience();
  const events = liveEvents(audience, secret);
  server = createServer((request, response) => {
    if (!events(request, response)) response.end();
  });
  openLiveChannel(server, audience, secret);
  openLiveSocketIo(server, audience, secret);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  address = `ws://localhost:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

function opened(socket: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.addEventListener('open', () => resolve());
    socket.addEventListener('error', () => reject(new Error('refused')));
  });
}

function nextFrame(socket: WebSocket): Promise<unknown> {
  return new Promise((resolve) => socket.addEventListener('message', (event) => resolve(event.data), { once: true }));
}

describe('the live channel', () => {
  it('opens for a customer token and relays that customer’s news', async () => {
    const socket = new WebSocket(`${address}/live`, ['bearer', aliceToken]);
    await opened(socket);

    const frame = nextFrame(socket);
    audience.tell({ customer: 'alice@demo-shop.test', orderId: 'o-1', frame: 'parcel news' });

    expect(await frame).toBe('parcel news');
    expect(socket.protocol).toBe('bearer');
    socket.close();
  });

  it('refuses a client without a token', async () => {
    await expect(opened(new WebSocket(`${address}/live`))).rejects.toThrow('refused');
  });

  it('refuses another path', async () => {
    await expect(opened(new WebSocket(`${address}/elsewhere`, ['bearer', aliceToken]))).rejects.toThrow('refused');
  });

  it('forgets a channel once its client closed it', async () => {
    const socket = new WebSocket(`${address}/live`, ['bearer', aliceToken]);
    await opened(socket);
    const closed = new Promise((resolve) => socket.addEventListener('close', resolve));
    socket.close();
    await closed;
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(audience.tell({ customer: 'alice@demo-shop.test', orderId: 'o-1', frame: 'parcel news' })).toBe(0);
  });
});

describe('a mute sent on the live channel', () => {
  it('is answered, and the order is no longer told on that channel', async () => {
    const socket = new WebSocket(`${address}/live`, ['bearer', aliceToken]);
    await opened(socket);

    const answer = nextFrame(socket);
    socket.send(JSON.stringify({ type: 'mute', orderId: 'o-1' }));

    expect(JSON.parse(String(await answer))).toEqual({ type: 'muted', orderId: 'o-1' });
    expect(audience.tell({ customer: 'alice@demo-shop.test', orderId: 'o-1', frame: 'parcel news' })).toBe(0);
    socket.close();
  });

  it('is ignored when the frame is not a mute', async () => {
    const socket = new WebSocket(`${address}/live`, ['bearer', aliceToken]);
    await opened(socket);
    socket.send('hello');
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(audience.tell({ customer: 'alice@demo-shop.test', orderId: 'o-1', frame: 'parcel news' })).toBe(1);
    socket.close();
  });
});

describe('the live news as Server-Sent Events', () => {
  function httpAddress(): string {
    return address.replace('ws://', 'http://');
  }

  it('streams a customer’s news, named by their type', async () => {
    const response = await fetch(`${httpAddress()}/live/events`, { headers: { authorization: `Bearer ${aliceToken}` } });
    const reader = response.body!.getReader();
    await reader.read(); // the opening comment

    expect(response.headers.get('content-type')).toBe('text/event-stream');
    audience.tell({ customer: 'alice@demo-shop.test', orderId: 'o-1', frame: JSON.stringify({ type: 'orderDelivered', orderId: 'o-1' }) });

    expect(new TextDecoder().decode((await reader.read()).value)).toBe('event: orderDelivered\ndata: {"orderId":"o-1"}\n\n');
    await reader.cancel();
  });

  it('refuses a request without a customer token', async () => {
    expect((await fetch(`${httpAddress()}/live/events`)).status).toBe(401);
  });

  it('leaves any other request to the JSON routes', async () => {
    expect(liveEvents(audience, secret)({ method: 'GET', url: '/stock-alerts' } as never, {} as never)).toBe(false);
  });
});

describe('the live channel over socket.io', () => {
  function connected(headers: Record<string, string>): Promise<Socket> {
    const socket = connectSocketIo(address.replace('ws://', 'http://'), { transports: ['websocket'], extraHeaders: headers, reconnection: false });
    return new Promise((resolve, reject) => {
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', (error) => reject(error));
    });
  }

  it('emits a customer’s news as an event of its name', async () => {
    const socket = await connected({ authorization: `Bearer ${aliceToken}` });
    const delivered = new Promise((resolve) => socket.once('orderDelivered', resolve));

    audience.tell({ customer: 'alice@demo-shop.test', orderId: 'o-1', frame: JSON.stringify({ type: 'orderDelivered', orderId: 'o-1' }) });

    expect(await delivered).toEqual({ orderId: 'o-1' });
    socket.disconnect();
  });

  it('answers a mute with muted, and tells that order no more on that socket', async () => {
    const socket = await connected({ authorization: `Bearer ${aliceToken}` });
    const answer = new Promise((resolve) => socket.once('muted', resolve));

    socket.emit('mute', { orderId: 'o-1' });

    expect(await answer).toEqual({ orderId: 'o-1' });
    expect(audience.tell({ customer: 'alice@demo-shop.test', orderId: 'o-1', frame: JSON.stringify({ type: 'orderDelivered', orderId: 'o-1' }) })).toBe(0);
    socket.disconnect();
  });

  it('refuses a client without a customer token', async () => {
    await expect(connected({})).rejects.toThrow('401 Unauthorized');
  });

  it('leaves the WebSocket channel on /live working beside it', async () => {
    const socket = new WebSocket(`${address}/live`, ['bearer', aliceToken]);
    await opened(socket);
    await new Promise((resolve) => setTimeout(resolve, 1_100));

    expect(socket.readyState).toBe(WebSocket.OPEN);
    socket.close();
  });
});
