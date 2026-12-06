import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

const APP = `<!doctype html><html><body><p id="loaded">loaded</p></body></html>`;

interface BrowserSeen {
  readonly now: number;
  readonly onLine: boolean;
  readonly width: number;
  readonly geolocation: string;
}

let server: http.Server;
let client: PlaywrightBrowserClient;
let under: BrowserSeen;
let loadedOffline: string | null;
let afterReset: BrowserSeen;
let realNow: number;
let flowsAfterReset: number;

function pageOf(browser: PlaywrightBrowserClient): Page {
  return (browser as unknown as { page: Page }).page;
}

function browserSeen(page: Page): Promise<BrowserSeen> {
  return page.evaluate(async () => ({
    now: Date.now(),
    onLine: navigator.onLine,
    width: innerWidth,
    geolocation: (await navigator.permissions.query({ name: 'geolocation' })).state,
  }));
}

beforeAll(async () => {
  server = http.createServer((_request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(APP));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;

  client = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${port}` });
  await client.open([], () => undefined);
  await client.reset();

  await client.applyConditions({
    clock: '2026-11-04T09:12:00Z',
    online: false,
    screen: { width: 390, height: 844 },
    permissions: ['geolocation'],
  });
  await client.navigate('/');
  loadedOffline = await pageOf(client).textContent('#loaded');
  under = await browserSeen(pageOf(client));

  await client.reset();
  await client.navigate('/');
  realNow = Date.now();
  afterReset = await browserSeen(pageOf(client));
  await pageOf(client).waitForTimeout(300);
  flowsAfterReset = (await browserSeen(pageOf(client))).now - afterReset.now;
  await client.close();
}, 60_000);

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('a scenario played under conditions of the browser', () => {
  it('reads the fixed instant as now', () => {
    expect(new Date(under.now).toISOString()).toBe('2026-11-04T09:12:00.000Z');
  });

  it('loads the page, then loses the network', () => {
    expect(loadedOffline).toBe('loaded');
    expect(under.onLine).toBe(false);
  });

  it('has the screen and the permissions it asked for', () => {
    expect(under.width).toBe(390);
    expect(under.geolocation).toBe('granted');
  });

  it('leaves the next scenario a browser as it was: real time flowing, online, its screen, nothing granted', () => {
    expect(Math.abs(afterReset.now - realNow)).toBeLessThan(2_000);
    expect(flowsAfterReset).toBeGreaterThan(200);
    expect(afterReset.onLine).toBe(true);
    expect(afterReset.width).toBe(1280);
    expect(afterReset.geolocation).toBe('prompt');
  });
});
