import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocketServer, type WebSocket as ServerSocket } from 'ws';

import { back } from '../../../src';
import type { Adapters } from '../../../src/adapters';
import { forgetDrivers } from '../../../src/internal';
import { pushDriver } from '../../../src/internal';

let server: Server;
let sockets: WebSocketServer;
let address: string;
let connected: Promise<{ socket: ServerSocket; protocols: string[]; received: unknown[] }>;

beforeEach(async () => {
  server = createServer();
  sockets = new WebSocketServer({ server, handleProtocols: (offered) => [...offered][0] ?? false });
  connected = new Promise((resolve) =>
    sockets.on('connection', (socket, request) => {
      const received: unknown[] = [];
      socket.on('message', (data) => received.push(JSON.parse(String(data))));
      const protocols = (request.headers['sec-websocket-protocol'] ?? '').split(',').map((protocol) => protocol.trim()).filter(Boolean);
      resolve({ socket, protocols, received });
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, resolve));
  address = `ws://localhost:${(server.address() as AddressInfo).port}/live`;
});

afterEach(async () => {
  // A test that refuses the address leaves no driver to close.
  await Promise.resolve().then(() => pushDriver().close()).catch(() => undefined);
  forgetDrivers();
  sockets.clients.forEach((socket) => socket.terminate());
  await new Promise((resolve) => server.close(resolve));
});

function collected(): readonly Adapters.PushedMessage[] {
  return pushDriver().collected();
}

async function eventually(check: () => void): Promise<void> {
  const until = Date.now() + 2_000;
  for (;;) {
    try {
      return check();
    } catch (error) {
      if (Date.now() > until) throw error;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
}

describe('the WebSocket client the library provides', () => {
  it('names each JSON frame by its type field, and gives the rest of the frame as its body', async () => {
    back().withPush('websocket', { url: address }).activate();
    await pushDriver().watch();
    const { socket } = await connected;

    socket.send(JSON.stringify({ type: 'orderShipped', orderId: 'o-1', trackingNumber: 'TRK-1' }));

    await eventually(() => expect(collected()).toEqual([{ subject: 'orderShipped', body: { orderId: 'o-1', trackingNumber: 'TRK-1' } }]));
  });

  it('reads the subject from the field the project names', async () => {
    back().withPush('websocket', { url: address, subjectField: 'event' }).activate();
    await pushDriver().watch();
    const { socket } = await connected;

    socket.send(JSON.stringify({ event: 'orderDelivered', orderId: 'o-1' }));

    await eventually(() => expect(collected()).toEqual([{ subject: 'orderDelivered', body: { orderId: 'o-1' } }]));
  });

  it('sends a frame carrying the subject in that same field, beside the body', async () => {
    back().withPush('websocket', { url: address }).activate();
    await pushDriver().watch();
    const { received } = await connected;

    await pushDriver().send('mute', { orderId: 'o-1' });

    await eventually(() => expect(received).toEqual([{ type: 'mute', orderId: 'o-1' }]));
  });

  it('refuses to send a body that cannot sit beside its subject field, naming the subject', async () => {
    back().withPush('websocket', { url: address }).activate();
    await pushDriver().watch();

    await expect(pushDriver().send('mute', 'o-1')).rejects.toThrow(
      'The body sent as "mute" must be an object, its fields sit beside "type" in the frame: give an object, or a codec.',
    );
  });

  it('offers the protocols the project gives, in order: a token a browser cannot set as a header', async () => {
    back().withPush('websocket', { url: address, protocols: ['bearer', 'a.token'] }).activate();
    await pushDriver().watch();

    expect((await connected).protocols).toEqual(['bearer', 'a.token']);
  });

  it('sends the headers the project gives, which Node lets a WebSocket set', async () => {
    let headers: Record<string, unknown> = {};
    sockets.on('connection', (_socket, request) => (headers = request.headers));
    back().withPush('websocket', { url: address, headers: { authorization: 'Bearer a.token' } }).activate();
    await pushDriver().watch();
    await connected;

    expect(headers).toMatchObject({ authorization: 'Bearer a.token' });
  });

  it('reads and writes through the codec of a project whose frames follow another convention', async () => {
    back()
      .withPush('websocket', { url: address,
        codec: {
          read: (frame) => {
            const { method, params, id, result } = frame as { method?: string; params?: unknown; id?: number; result?: unknown };
            return method !== undefined ? { subject: method, body: params } : { subject: `reply:${id}`, body: result };
          },
          write: (subject, body) => ({ jsonrpc: '2.0', method: subject, params: body }),
        },
      })
      .activate();
    await pushDriver().watch();
    const { socket, received } = await connected;

    socket.send(JSON.stringify({ jsonrpc: '2.0', method: 'orderShipped', params: { orderId: 'o-1' } }));
    socket.send(JSON.stringify({ jsonrpc: '2.0', id: 7, result: { muted: true } }));
    await pushDriver().send('mute', { orderId: 'o-1' });

    await eventually(() =>
      expect(collected()).toEqual([
        { subject: 'orderShipped', body: { orderId: 'o-1' } },
        { subject: 'reply:7', body: { muted: true } },
      ]),
    );
    await eventually(() => expect(received).toEqual([{ jsonrpc: '2.0', method: 'mute', params: { orderId: 'o-1' } }]));
  });

  it('keeps no message of a frame its codec does not name: not JSON, or without the subject field', async () => {
    back().withPush('websocket', { url: address }).activate();
    await pushDriver().watch();
    const { socket } = await connected;

    socket.send('ping');
    socket.send(JSON.stringify({ orderId: 'o-1' }));
    socket.send(JSON.stringify({ type: 'orderShipped', orderId: 'o-2' }));

    await eventually(() => expect(collected()).toEqual([{ subject: 'orderShipped', body: { orderId: 'o-2' } }]));
  });

  it('gives a frame that is not JSON to the codec as its text', async () => {
    back()
      .withPush('websocket', { url: address, codec: { read: (frame) => ({ subject: 'text', body: frame }), write: (subject) => subject } })
      .activate();
    await pushDriver().watch();
    const { socket } = await connected;

    socket.send('ping');

    await eventually(() => expect(collected()).toEqual([{ subject: 'text', body: 'ping' }]));
  });

  it('leaves the channel unobserved when the server refuses the connection, naming the address', async () => {
    const refusing = `ws://localhost:${(server.address() as AddressInfo).port}/live`;
    sockets.close();
    server.removeAllListeners('upgrade');
    server.on('upgrade', (_request, socket) => socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'));
    back().withPush('websocket', { url: refusing }).activate();

    await pushDriver().watch();

    expect(pushDriver().refusal()).toBe(`The push channel ${refusing} refused the connection.`);
  });
});

describe('a WebSocket the server closes', () => {
  it('fails the reads that follow, with the close code', async () => {
    back().withPush('websocket', { url: address }).activate();
    await pushDriver().watch();
    const { socket } = await connected;

    socket.close(4000, 'restarting');

    await eventually(() => expect(collected).toThrow(`The push channel ${address} closed (code 4000).`));
  });

  it('is no cut when the library closes it', async () => {
    back().withPush('websocket', { url: address }).activate();
    await pushDriver().watch();
    await connected;

    await pushDriver().close();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(collected()).toEqual([]);
  });
});

describe('the address of a push channel', () => {
  it('is a ws:// or wss:// URL for a WebSocket; any other scheme is refused', () => {
    expect(() => back().withPush('websocket', { url: 'http://localhost:3003/live' })).toThrow(
      '"http://localhost:3003/live" is no WebSocket address: use ws:// or wss://.',
    );
  });

  it('still takes a client of the project, for a transport the library does not know', () => {
    back().withPush({ async open() {}, async close() {} }).activate();

    expect(pushDriver().collected()).toEqual([]);
  });
});
