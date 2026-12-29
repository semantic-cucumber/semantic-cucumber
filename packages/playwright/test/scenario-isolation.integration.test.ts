import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

// An app that keeps working after its scenario ended: once started, it writes the cart late, as a checkout whose
// last order answers after the scenario's Then.
const APP = `<!doctype html><html><body>
  <button id="start" onclick="setTimeout(() => localStorage.setItem('cart', 'written by the scenario before'), 300)">Start</button>
  </body></html>`;

let server: http.Server;
let storageAfterTheLateWrite: Record<string, string>;
let documentsServed = 0;

beforeAll(async () => {
  server = http.createServer((_request, response) => {
    documentsServed += 1;
    response.writeHead(200, { 'content-type': 'text/html' }).end(APP);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;

  const client = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${port}` });
  await client.open([], () => undefined);
  await client.click({ kind: 'role', role: 'button', name: 'Start' });

  // The next scenario: the library resets the browser, then the scenario seeds what its customer brings.
  documentsServed = 0;
  await client.reset();
  await client.seedLocalStorage({ cart: 'seeded by the next scenario' });
  await new Promise((resolve) => setTimeout(resolve, 600));

  storageAfterTheLateWrite = (await client.readSession()).localStorage;
  await client.close();
}, 60_000);

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('a scenario’s browser', () => {
  it('starts free of what the app of the scenario before was still doing', () => {
    expect(storageAfterTheLateWrite).toEqual({ cart: 'seeded by the next scenario' });
  });

  it('asks the app for no page between scenarios: the next scenario opens the one it needs', () => {
    expect(documentsServed).toBe(0);
  });
});
