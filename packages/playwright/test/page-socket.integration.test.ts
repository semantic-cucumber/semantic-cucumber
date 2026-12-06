import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

// A page that subscribes to its room once its socket opens, and acknowledges what it is pushed.
const APP = `<!doctype html><html><body><script>
  const socket = new WebSocket(location.origin.replace('http', 'ws') + '/live');
  socket.addEventListener('open', () => socket.send(JSON.stringify({ type: 'subscribe', room: 'order-1' })));
  socket.addEventListener('message', (event) => socket.send(JSON.stringify({ type: 'ack', of: JSON.parse(event.data).type })));
</script></body></html>`;

let server: http.Server;
const received: string[] = [];
let afterReload: string[] = [];

function pageOf(browser: PlaywrightBrowserClient): Page {
  return (browser as unknown as { page: Page }).page;
}

async function until(condition: () => boolean): Promise<void> {
  for (let tries = 0; tries < 100 && !condition(); tries += 1) await new Promise((resolve) => setTimeout(resolve, 50));
}

beforeAll(async () => {
  server = http.createServer((_request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(APP));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;

  const client = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${port}` });
  const socket = client.routeWebSocket('**/live');
  socket.onMessage((frame) => received.push(frame));
  await client.open([], () => undefined);
  await until(() => received.length === 1);
  await socket.send(JSON.stringify({ type: 'orderShipped' }));
  await until(() => received.length === 2);

  await pageOf(client).reload();
  await until(() => received.length === 3);
  afterReload = received.slice(2);
  await client.close();
}, 60_000);

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('the socket of the page, intercepted', () => {
  it('hands over what the page sends, and what it answers to a frame the suite pushes', () => {
    expect(received.slice(0, 2).map((frame) => JSON.parse(frame))).toEqual([
      { type: 'subscribe', room: 'order-1' },
      { type: 'ack', of: 'orderShipped' },
    ]);
  });

  it('keeps listening once a new document opens the socket again', () => {
    expect(afterReload.map((frame) => JSON.parse(frame))).toEqual([{ type: 'subscribe', room: 'order-1' }]);
  });
});
