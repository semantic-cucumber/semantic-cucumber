import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

// A login that keeps its token where MSAL and oidc-client-ts do, sets a cookie on a path of its own, and opens a
// database as Firebase does.
const APP = `<!doctype html><html><body>
  <button id="login" onclick="
    sessionStorage.setItem('oidc.user', 'alice-token');
    localStorage.setItem('theme', 'dark');
    indexedDB.open('firebase-auth', 1);
  ">Sign in</button>
  </body></html>`;

let server: http.Server;
let client: PlaywrightBrowserClient;
let afterLogin: Adapters.SessionState;
let afterReset: Adapters.SessionState;
let databasesAfterReset: readonly unknown[];
let restored: Adapters.SessionState;
let afterRemoval: Adapters.SessionState;

function pageOf(browser: PlaywrightBrowserClient): Page {
  return (browser as unknown as { page: Page }).page;
}

beforeAll(async () => {
  server = http.createServer((request, response) => {
    const sso = request.url === '/' ? { 'set-cookie': 'sso=alice-sso; Path=/account; HttpOnly; SameSite=Strict' } : {};
    response.writeHead(200, { 'content-type': 'text/html', ...sso }).end(APP);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;

  client = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${port}` });
  await client.open([], () => undefined);
  await client.click({ kind: 'role', role: 'button', name: 'Sign in' });
  await pageOf(client).waitForFunction(async () => (await indexedDB.databases()).length > 0);
  afterLogin = await client.readSession();

  await client.reset();
  afterReset = await client.readSession();
  databasesAfterReset = await pageOf(client).evaluate(() => indexedDB.databases());

  await client.applySession(afterLogin);
  restored = await client.readSession();
  // Kept beside the session, which the removal must leave in place.
  await pageOf(client).evaluate(() => localStorage.setItem('cart', 'two mugs'));
  await client.removeSession(afterLogin);
  afterRemoval = await client.readSession();
  await client.close();
}, 60_000);

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('the browser of a scenario', () => {
  it('reads a session from sessionStorage too, and its cookies with their attributes', () => {
    expect(afterLogin.sessionStorage).toEqual({ 'oidc.user': 'alice-token' });
    expect(afterLogin.localStorage).toEqual({ theme: 'dark' });
    expect(afterLogin.cookies.sso).toMatchObject({ value: 'alice-sso', path: '/account', httpOnly: true, sameSite: 'Strict' });
  });

  it('starts the next scenario with no cookie, no storage and no database left', () => {
    expect(afterReset).toEqual({ cookies: {}, localStorage: {}, sessionStorage: {} });
    expect(databasesAfterReset).toEqual([]);
  });

  it('puts a session back as it was read, cookie attributes included', () => {
    expect(restored.sessionStorage).toEqual({ 'oidc.user': 'alice-token' });
    expect(restored.cookies.sso).toMatchObject({ value: 'alice-sso', path: '/account', httpOnly: true, sameSite: 'Strict' });
  });

  it('takes a session away, and only it', () => {
    expect(afterRemoval).toEqual({ cookies: {}, localStorage: { cart: 'two mugs' }, sessionStorage: {} });
  });
});
