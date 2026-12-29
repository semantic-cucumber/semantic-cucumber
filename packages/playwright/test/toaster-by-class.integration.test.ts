import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

// One notification kept in the page, shown by dropping a class, as some component libraries do; and a toaster that
// inserts each toast, as most do.
const PAGE = `<!doctype html><html><head><style>.is-hidden { display: none }</style></head><body>
  <div class="notification is-hidden"></div>
  <button id="welcome">Welcome</button>
  <button id="expire">Expire</button>
  <button id="hide">Hide</button>
  <button id="insert">Insert</button>
  <script>
    const notification = document.querySelector('.notification');
    const show = (text) => { notification.textContent = text; notification.classList.remove('is-hidden'); };
    document.getElementById('welcome').onclick = () => show('Connection OK');
    document.getElementById('expire').onclick = () => show('Session expired');
    document.getElementById('hide').onclick = () => notification.classList.add('is-hidden');
    document.getElementById('insert').onclick = () => {
      const toast = document.createElement('div');
      toast.className = 'notification';
      toast.textContent = 'Inserted';
      document.body.append(toast);
      toast.classList.add('shown');
    };
  </script>
</body></html>`;

let server: http.Server;
const apparitions: Adapters.DomApparition[] = [];

beforeAll(async () => {
  server = http.createServer((_request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(PAGE));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;

  const client = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${port}` });
  const toaster = { subject: 'toasts', select: '.notification', selectKind: 'css' as const, data: '(element) => ({ text: element.textContent.trim() })', mode: 'journal' as const, capture: false };
  await client.open([toaster], (apparition) => apparitions.push(apparition));
  for (const name of ['Welcome', 'Expire', 'Hide', 'Expire', 'Insert']) {
    await client.click({ kind: 'role', role: 'button', name });
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
  await client.close();
}, 60_000);

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('a toaster', () => {
  it('hears a notification shown by a class, each new message, a message shown again, and a toast inserted, once each', () => {
    expect(apparitions.flatMap((apparition) => apparition.items)).toEqual([
      { text: 'Connection OK' },
      { text: 'Session expired' },
      { text: 'Session expired' },
      { text: 'Inserted' },
    ]);
  });
});
