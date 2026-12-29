import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { Server as SocketIoServer, type Socket as ServerSocket } from 'socket.io';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { back } from '../../../src';
import type { Adapters } from '../../../src/adapters';
import { forgetDrivers } from '../../../src/internal';
import { pushDriver } from '../../../src/internal';

let server: Server;
let io: SocketIoServer;
let port: number;
let refusing: boolean;
let connected: Promise<{ socket: ServerSocket; headers: IncomingHttpHeaders; received: unknown[][] }>;

beforeEach(async () => {
  refusing = false;
  server = createServer();
  io = new SocketIoServer(server);
  io.use((_socket, next) => (refusing ? next(new Error('401 Unauthorized')) : next()));
  connected = new Promise((resolve) =>
    io.on('connection', (socket) => {
      const received: unknown[][] = [];
      socket.onAny((subject: string, ...args: unknown[]) => received.push([subject, ...args]));
      resolve({ socket, headers: socket.handshake.headers, received });
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, resolve));
  port = (server.address() as AddressInfo).port;
});

afterEach(async () => {
  // A test that refuses the address leaves no driver to close.
  await Promise.resolve().then(() => pushDriver().close()).catch(() => undefined);
  forgetDrivers();
  await new Promise((resolve) => io.close(() => resolve(undefined)));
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

describe('the socket.io client the library provides', () => {
  it('names each message by its event, and gives its data as the body', async () => {
    back().withPush('socket.io', { url: `http://localhost:${port}` }).activate();
    await pushDriver().watch();
    const { socket } = await connected;

    socket.emit('orderShipped', { orderId: 'o-1', trackingNumber: 'TRK-1' });

    await eventually(() => expect(collected()).toEqual([{ subject: 'orderShipped', body: { orderId: 'o-1', trackingNumber: 'TRK-1' } }]));
  });

  it('gives the data of an event emitted with several arguments as their list', async () => {
    back().withPush('socket.io', { url: `http://localhost:${port}` }).activate();
    await pushDriver().watch();
    const { socket } = await connected;

    socket.emit('progress', 'o-1', 40);

    await eventually(() => expect(collected()).toEqual([{ subject: 'progress', body: ['o-1', 40] }]));
  });

  it('emits what a view sends, the subject as the event', async () => {
    back().withPush('socket.io', { url: `http://localhost:${port}` }).activate();
    await pushDriver().watch();
    const { received } = await connected;

    await pushDriver().send('mute', { orderId: 'o-1' });

    await eventually(() => expect(received).toEqual([['mute', { orderId: 'o-1' }]]));
  });

  it('sends the headers the project gives with its handshake', async () => {
    back().withPush('socket.io', { url: `http://localhost:${port}`, headers: { authorization: 'Bearer a.token' } }).activate();
    await pushDriver().watch();

    expect((await connected).headers).toMatchObject({ authorization: 'Bearer a.token' });
  });

  it('leaves the channel unobserved when the server refuses the client, naming the address and what the server said', async () => {
    refusing = true;
    const address = `http://localhost:${port}`;
    back().withPush('socket.io', { url: address }).activate();
    await pushDriver().watch();

    expect(pushDriver().refusal()).toBe(`The push channel ${address} refused the connection (401 Unauthorized).`);
  });

  it('sends the auth the project gives with its handshake', async () => {
    back().withPush('socket.io', { url: `http://localhost:${port}`, auth: { token: 'a.token' } }).activate();
    await pushDriver().watch();

    expect((await connected).socket.handshake.auth).toEqual({ token: 'a.token' });
  });

  // A token taken once at the declaration expires during a long run: each scenario asks for its own.
  it('asks the auth function again at each connection, and sends what it resolves to', async () => {
    let asked = 0;
    back()
      .withPush('socket.io', { url: `http://localhost:${port}`, auth: async () => ({ token: `token-${++asked}` }) })
      .activate();
    await pushDriver().watch();
    expect((await connected).socket.handshake.auth).toEqual({ token: 'token-1' });

    await pushDriver().endScenario();
    await pushDriver().watch();

    expect(asked).toBe(2);
  });

  it('leaves the channel unobserved when the auth function fails, naming its error', async () => {
    const address = `http://localhost:${port}`;
    back()
      .withPush('socket.io', { url: address, auth: async () => { throw new Error('no token for the customer'); } })
      .activate();
    await pushDriver().watch();

    expect(pushDriver().refusal()).toBe(`The push channel ${address} could not get its auth (no token for the customer).`);
  });

  it('is an http:// or https:// URL, the server\'s own; any other scheme is refused', () => {
    expect(() => back().withPush('socket.io', { url: 'ws://localhost:3003' })).toThrow(
      '"ws://localhost:3003" is no socket.io address: use http:// or https://, the address of the server.',
    );
  });
});

describe('an http:// address that is no stream of Server-Sent Events', () => {
  it('fails the watch saying so, and how to name a socket.io channel', async () => {
    const page = createServer((_request, response) => response.writeHead(200, { 'Content-Type': 'text/html' }).end('<html></html>'));
    await new Promise<void>((resolve) => page.listen(0, resolve));
    const address = `http://localhost:${(page.address() as AddressInfo).port}/`;
    back().withPush('sse', { url: address }).activate();

    await expect(pushDriver().watch()).rejects.toThrow(
      `${address} answers no stream of Server-Sent Events (text/html). A socket.io server is declared withPush('socket.io', { url }).`,
    );
    await new Promise((resolve) => page.close(resolve));
  });
});

describe('a socket.io connection the server drops', () => {
  it('fails the reads that follow, with the reason socket.io gives', async () => {
    const url = `http://localhost:${port}`;
    back().withPush('socket.io', { url }).activate();
    await pushDriver().watch();
    const { socket } = await connected;

    socket.disconnect(true);

    await eventually(() => expect(collected).toThrow(`The push channel ${url} closed (io server disconnect).`));
  });

  it('is no cut when the library closes it', async () => {
    back().withPush('socket.io', { url: `http://localhost:${port}` }).activate();
    await pushDriver().watch();
    await connected;

    await pushDriver().close();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(collected()).toEqual([]);
  });
});
