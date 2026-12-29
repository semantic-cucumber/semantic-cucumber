import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

// The page downloads a photo as a protected front does, then notes what arrived where the test can read it.
const APP = `<!doctype html><html><body><script>
  fetch('/api/photos/7').then(async (response) => {
    const blob = await response.blob();
    const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
    localStorage.setItem('received', JSON.stringify({ type: blob.type, bytes }));
  });
</script></body></html>`;

let server: http.Server;
let received: string | undefined;

beforeAll(async () => {
  server = http.createServer((request, response) => {
    if (request.url === '/') response.writeHead(200, { 'content-type': 'text/html' }).end(APP);
    else response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;

  const client = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${port}` });
  await client.open([], () => undefined);
  await client.route((request) =>
    request.url.endsWith('/api/photos/7') ? { status: 200, body: new Uint8Array([0xff, 0xd8, 0xff, 0x00]), contentType: 'image/jpeg' } : null,
  );
  await client.navigate('/');
  await new Promise((resolve) => setTimeout(resolve, 500));
  received = (await client.readSession()).localStorage['received'];
  await client.close();
}, 60_000);

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('a mocked call answered by a file', () => {
  it('reaches the page byte for byte, under its type', () => {
    expect(JSON.parse(received ?? '{}')).toEqual({ type: 'image/jpeg', bytes: [0xff, 0xd8, 0xff, 0x00] });
  });
});
