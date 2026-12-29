import { createServer, type IncomingHttpHeaders, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { back } from '../../../src';
import type { Adapters } from '../../../src/adapters';
import { forgetDrivers } from '../../../src/internal';
import { pushDriver } from '../../../src/internal';

let server: Server;
let address: string;
let status: number;
let connected: Promise<{ stream: ServerResponse; headers: IncomingHttpHeaders }>;

beforeEach(async () => {
  status = 200;
  connected = new Promise((resolve) => {
    server = createServer((request, response) => {
      response.writeHead(status, { 'Content-Type': 'text/event-stream' });
      if (status !== 200) return void response.end();
      response.write(': open\n\n');
      resolve({ stream: response, headers: request.headers });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  address = `http://localhost:${(server.address() as AddressInfo).port}/live/events`;
});

afterEach(async () => {
  // A test that refuses the address leaves no driver to close.
  await Promise.resolve().then(() => pushDriver().close()).catch(() => undefined);
  forgetDrivers();
  server.closeAllConnections();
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

describe('the Server-Sent Events client the library provides', () => {
  it('names each event by its event line, and gives its JSON data as the body', async () => {
    back().withPush('sse', { url: address }).activate();
    await pushDriver().watch();
    const { stream } = await connected;

    stream.write('event: orderShipped\ndata: {"orderId":"o-1","trackingNumber":"TRK-1"}\n\n');

    await eventually(() => expect(collected()).toEqual([{ subject: 'orderShipped', body: { orderId: 'o-1', trackingNumber: 'TRK-1' } }]));
  });

  it('names an event without an event line "message", as the standard does', async () => {
    back().withPush('sse', { url: address }).activate();
    await pushDriver().watch();
    const { stream } = await connected;

    stream.write('data: {"orderId":"o-1"}\n\n');

    await eventually(() => expect(collected()).toEqual([{ subject: 'message', body: { orderId: 'o-1' } }]));
  });

  it('joins the data lines of one event, gives data that is not JSON as its text, and skips comments and ids', async () => {
    back().withPush('sse', { url: address }).activate();
    await pushDriver().watch();
    const { stream } = await connected;

    stream.write(': still there\n\nid: 7\nevent: note\ndata: first line\ndata: second line\n\n');

    await eventually(() => expect(collected()).toEqual([{ subject: 'note', body: 'first line\nsecond line' }]));
  });

  it('reads an event split across chunks of the stream', async () => {
    back().withPush('sse', { url: address }).activate();
    await pushDriver().watch();
    const { stream } = await connected;

    stream.write('event: orderDeli');
    stream.write('vered\ndata: {"orderId":');
    stream.write('"o-1"}\n\n');

    await eventually(() => expect(collected()).toEqual([{ subject: 'orderDelivered', body: { orderId: 'o-1' } }]));
  });

  it('reads one event when the stream is cut between the CR and the LF of a line end', async () => {
    back().withPush('sse', { url: address }).activate();
    await pushDriver().watch();
    const { stream } = await connected;

    stream.write('event: note\r\ndata: first line\r');
    await new Promise((resolve) => setTimeout(resolve, 50));
    stream.write('\ndata: second line\r\n\r\n');

    await eventually(() => expect(collected()).toEqual([{ subject: 'note', body: 'first line\nsecond line' }]));
  });

  it('sends the headers the project gives: the token of a client that only listens', async () => {
    back().withPush('sse', { url: address, headers: { authorization: 'Bearer a.token' } }).activate();
    await pushDriver().watch();

    expect((await connected).headers).toMatchObject({ authorization: 'Bearer a.token', accept: 'text/event-stream' });
  });

  it('reads the subject from a field of the data when the server names its messages there', async () => {
    back().withPush('sse', { url: address, subjectField: 'type' }).activate();
    await pushDriver().watch();
    const { stream } = await connected;

    stream.write('data: {"type":"orderShipped","orderId":"o-1"}\n\n');

    await eventually(() => expect(collected()).toEqual([{ subject: 'orderShipped', body: { orderId: 'o-1' } }]));
  });

  it('cannot send: the stream goes one way, and the call says so', async () => {
    back().withPush('sse', { url: address }).activate();
    await pushDriver().watch();

    await expect(pushDriver().send('mute', { orderId: 'o-1' })).rejects.toThrow(
      'The push client cannot send "mute": give it a send(subject, body) method.',
    );
  });

  it('leaves the channel unobserved when the server refuses the stream, naming the address and the status', async () => {
    status = 401;
    back().withPush('sse', { url: address }).activate();

    await pushDriver().watch();

    expect(pushDriver().refusal()).toBe(`The push channel ${address} refused the connection (401).`);
  });

  it('is an http:// or https:// URL; any other scheme is refused', () => {
    expect(() => back().withPush('sse', { url: 'ws://localhost:3003/live' })).toThrow(
      '"ws://localhost:3003/live" is no Server-Sent Events address: use http:// or https://.',
    );
  });
});

describe('a stream of Server-Sent Events the server ends', () => {
  it('fails the reads that follow, saying the server ended the stream', async () => {
    back().withPush('sse', { url: address }).activate();
    await pushDriver().watch();
    const { stream } = await connected;

    stream.end();

    await eventually(() => expect(collected).toThrow(`The push channel ${address} closed: the server ended the stream.`));
  });

  it('is no cut when the library closes it', async () => {
    back().withPush('sse', { url: address }).activate();
    await pushDriver().watch();
    await connected;

    await pushDriver().close();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(collected()).toEqual([]);
  });
});
