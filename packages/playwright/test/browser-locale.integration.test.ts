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

describe('the language and time zone of the acting actor', () => {
  const read = (page: Page) =>
    page.evaluate(() => ({
      language: navigator.language,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      brands: (navigator as unknown as { userAgentData?: { brands: unknown[] } }).userAgentData?.brands.length,
    }));

  it('replaces the configured one on the open page, survives a reload, and leaves at the reset', async () => {
    const port = (server.address() as AddressInfo).port;
    const client = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${port}`, locale: 'fr-FR', timezoneId: 'Asia/Tokyo' });
    await client.open([], () => undefined);
    const page = (client as unknown as { page: Page }).page;
    const configured = await read(page);

    await client.useLocale({ language: 'de-DE', timezone: 'Europe/Paris' });
    const asked = page.waitForRequest((request) => request.url().endsWith('/reloaded'));
    await page.goto('/reloaded');
    const german = await read(page);
    const header = (await asked).headers()['accept-language'];
    await client.useLocale({ language: 'en-GB' });
    const english = await read(page);
    await client.reset();
    await page.goto('/');
    const givenBack = await read(page);
    await client.close();

    expect(german).toEqual({ language: 'de-DE', timeZone: 'Europe/Paris', brands: configured.brands });
    expect(header).toBe('de-DE');
    expect(english).toMatchObject({ language: 'en-GB', timeZone: 'Asia/Tokyo' });
    expect(givenBack).toEqual(configured);
  }, 60_000);

  it('refuses a configured time zone that is none', async () => {
    await expect(new PlaywrightBrowserClient({ timezoneId: 'Paris' }).open([], () => undefined)).rejects.toThrow(/"Paris"/);
  }, 60_000);
});
