import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

const PHOTO = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108020000009077533de00000000c4944415408d763f8cfc000000301010018dd8db40000000049454e44ae426082', 'hex');

// The page shows one photo through a blob address it keeps, and points another at one it revokes at once.
const PAGE = `<!doctype html><html><body>
  <img id="kept" alt="kept"><img id="revoked" alt="revoked">
  <script>
    fetch('/photo.png').then((response) => response.blob()).then((blob) => {
      document.getElementById('kept').src = URL.createObjectURL(blob);
      const revoked = URL.createObjectURL(blob);
      document.getElementById('revoked').src = revoked;
      URL.revokeObjectURL(revoked);
    });
  </script>
</body></html>`;

let server: http.Server;
let assets: Adapters.ReplayAssets;
let blobAddresses: string[];

beforeAll(async () => {
  server = http.createServer((request, response) => {
    if (request.url === '/photo.png') response.writeHead(200, { 'content-type': 'image/png' }).end(PHOTO);
    else response.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;

  const client = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${port}`, replay: true });
  await client.open([], () => undefined);
  await new Promise((resolve) => setTimeout(resolve, 500));
  const outcome = await client.replay!.captureOutcome();
  blobAddresses = JSON.stringify(outcome?.snapshot ?? {}).match(/blob:http:[^"]+/g) ?? [];
  assets = await client.replay!.assets();
  await client.close();
}, 60_000);

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('the replay of a photo a page shows through a blob address', () => {
  it('keeps the photo the page still holds, byte for byte', () => {
    const kept = blobAddresses.find((url) => assets.byUrl[url] !== undefined);
    const content = kept === undefined ? undefined : assets.contents[assets.byUrl[kept]!];
    expect(content?.contentType).toBe('image/png');
    expect(Buffer.from(content?.base64 ?? '', 'base64')).toEqual(PHOTO);
  });

  it('names the address the page revoked before the capture, never leaving it broken without a word', () => {
    const revoked = blobAddresses.filter((url) => assets.byUrl[url] === undefined);
    expect(revoked).toHaveLength(1);
    expect(assets.missing).toEqual(revoked);
  });
});
