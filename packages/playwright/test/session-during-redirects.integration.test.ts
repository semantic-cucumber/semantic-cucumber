import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

const REDIRECT_HOPS = 8;
const SIGN_INS = 20;

// An OIDC sign-in stores its token, then bounces through the identity provider and back before landing.
const SIGN_IN_PAGE = `<!doctype html><html><body>
  <button id="login" onclick="localStorage.setItem('member', 'member-token'); location.href = '/hop/1';">Sign in</button>
  </body></html>`;

function hopPage(hop: number): string {
  const next = hop < REDIRECT_HOPS ? `<script>location.replace('/hop/${hop + 1}')</script>` : '';
  return `<!doctype html><html><body>hop ${hop}${next}</body></html>`;
}

let server: http.Server;
let client: PlaywrightBrowserClient;

function pageOf(browser: PlaywrightBrowserClient): Page {
  return (browser as unknown as { page: Page }).page;
}

beforeAll(async () => {
  server = http.createServer((request, response) => {
    const hop = /^\/hop\/(\d+)$/.exec(request.url ?? '');
    response.writeHead(200, { 'content-type': 'text/html' }).end(hop ? hopPage(Number(hop[1])) : SIGN_IN_PAGE);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  client = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${(server.address() as AddressInfo).port}` });
  await client.open([], () => undefined);
}, 60_000);

afterAll(async () => {
  await client.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('a session read while the application is still redirecting', () => {
  it('is read once the page settles, so neither the read nor the next gesture meets a page that went away', async () => {
    const outcomes: string[] = [];
    for (let attempt = 0; attempt < SIGN_INS; attempt += 1) {
      try {
        await client.navigate('/');
        await client.click({ kind: 'role', role: 'button', name: 'Sign in' });
        outcomes.push((await client.readSession()).localStorage.member ?? 'no token');
        await client.reset();
      } catch (error) {
        outcomes.push((error as Error).message.split('\n')[0]!);
        await pageOf(client).waitForURL(`**/hop/${REDIRECT_HOPS}`);
        await client.reset();
      }
    }

    expect(outcomes).toEqual(Array(SIGN_INS).fill('member-token'));
  }, 120_000);
});
