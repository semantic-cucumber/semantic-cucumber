import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

// The people of an album, each row with the same button: only what a row shows tells them apart.
const PAGE = `<!doctype html><html><body>
  <ul>
    <li><strong>Bobby</strong> <button>Retirer</button></li>
    <li><strong>Bob</strong> <button>Retirer</button></li>
    <li><strong>Alice</strong> <button>Retirer</button></li>
  </ul>
  <p id="withdrawn"></p>
  <script>
    for (const button of document.querySelectorAll('li button')) {
      button.onclick = () => (document.getElementById('withdrawn').textContent = button.parentElement.querySelector('strong').textContent);
    }
  </script>
</body></html>`;

const rowOf = (name: string): Adapters.SerializedLocator => ({ kind: 'css', value: 'li', has: [{ select: 'strong', text: name }] });
const withdrawOf = (name: string): Adapters.SerializedLocator => ({ kind: 'role', role: 'button', name: 'Retirer', within: rowOf(name) });
const withdrawn = { subject: 'withdrawn', select: '#withdrawn', selectKind: 'css' as const, data: '(element) => ({ name: element.textContent })', mode: 'state' as const, capture: false };

let server: http.Server;
let baseUrl = '';
let client: PlaywrightBrowserClient;

beforeAll(async () => {
  server = http.createServer((_request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(PAGE));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

beforeEach(async () => {
  client = new PlaywrightBrowserClient({ baseUrl });
  await client.open([], () => {});
  await client.navigate('/');
});

afterEach(() => client.close());

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('the reference client, on a list whose rows carry the same button', () => {
  it('says it filters by content', () => {
    expect(client.filtersByContent).toBe(true);
  });

  it('acts inside the row that holds exactly the text, not the first row nor one that only contains it', async () => {
    await client.click(withdrawOf('Bob'));

    expect((await client.snapshot(withdrawn)).items).toEqual([{ name: 'Bob' }]);
  });

  it('finds no row for a text no row holds, rather than another one', async () => {
    await expect(client.click(withdrawOf('Carol'))).rejects.toThrow();
  }, 45_000);
});
