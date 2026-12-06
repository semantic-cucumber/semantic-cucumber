import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

// A page whose call the server never answers, as a call cut short by the next page: Chromium drops it without
// Playwright saying it ended or failed.
const HANGING = `<!doctype html><html><body><script>fetch('/never')</script><a href="/second">Second</a></body></html>`;
const SECOND = `<!doctype html><html><body><p>Second page</p></body></html>`;

let server: http.Server;
let settledAfterLeaving: number;

beforeAll(async () => {
  server = http.createServer((request, response) => {
    if (request.url === '/never') return;
    response.writeHead(200, { 'content-type': 'text/html' }).end(request.url === '/second' ? SECOND : HANGING);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;

  const client = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${port}` });
  await client.open([], () => undefined);
  await client.navigate(`http://localhost:${port}/first`);
  await client.navigate(`http://localhost:${port}/second`);
  const started = Date.now();
  await client.settled();
  settledAfterLeaving = Date.now() - started;
  await client.close();
  server.closeAllConnections();
}, 60_000);

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('the rest of a page', () => {
  it('is not held by a call of the page left, which never ends', () => {
    expect(settledAfterLeaving).toBeLessThan(1_500);
  });
});
