import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

let server: http.Server;
let shown: { language: string; timeZone: string; date: string };

beforeAll(async () => {
  server = http.createServer((_request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><body></body>'));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;

  const client = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${port}`, locale: 'fr-FR', timezoneId: 'Asia/Tokyo' });
  await client.open([], () => undefined);
  const page = (client as unknown as { page: Page }).page;
  shown = await page.evaluate(() => ({
    language: navigator.language,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    date: new Date(Date.UTC(2026, 9, 14, 20, 0)).toLocaleString(),
  }));
  await client.close();
}, 60_000);

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('the language and time zone of the browser', () => {
  it('are the ones the configuration gives, whatever the machine', () => {
    expect(shown.language).toBe('fr-FR');
    expect(shown.timeZone).toBe('Asia/Tokyo');
    expect(shown.date).toBe('15/10/2026 05:00:00');
  });
});
