import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

// The app opens its database at version 1 and creates its store only on an upgrade, as an app's migration does.
const APP = `<!doctype html><html><body><p id="found"></p><script>
  const opening = indexedDB.open('bench', 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore('notes', { keyPath: 'id' });
  opening.onsuccess = () => {
    const reading = opening.result.transaction('notes').objectStore('notes').getAll();
    reading.onsuccess = () => {
      document.getElementById('found').textContent = JSON.stringify({
        draft: sessionStorage.getItem('draft'),
        cookie: document.cookie,
        notes: reading.result.map((note) => note.text),
      });
    };
  };
</script></body></html>`;

const BENCH_DATABASE = { name: 'bench', version: 1, stores: [{ name: 'notes', keyPath: 'id' }] };

let server: http.Server;
let client: PlaywrightBrowserClient;
let foundByTheApp: unknown;
let sessionStorageRead: Record<string, string>;
let notesRead: readonly unknown[];
let missingStoreRead: readonly unknown[];
let missingDatabaseRead: readonly unknown[];
let databasesAfterTheReads: readonly (string | undefined)[];

function pageOf(browser: PlaywrightBrowserClient): Page {
  return (browser as unknown as { page: Page }).page;
}

beforeAll(async () => {
  server = http.createServer((_request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(APP));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;

  client = new PlaywrightBrowserClient({ baseUrl: `http://localhost:${port}` });
  await client.open([], () => undefined);
  await client.reset();

  await client.seedSessionStorage({ draft: 'half-written' });
  await client.seedCookie('theme', 'light');
  await client.seedIndexedDb(BENCH_DATABASE, 'notes', [{ id: 'n1', text: 'buy milk' }]);
  await client.navigate('/');
  await pageOf(client).waitForFunction(() => document.getElementById('found')?.textContent !== '');
  foundByTheApp = JSON.parse((await pageOf(client).textContent('#found')) ?? 'null');

  sessionStorageRead = await client.readSessionStorage();
  notesRead = await client.readIndexedDb('bench', 'notes');
  missingStoreRead = await client.readIndexedDb('bench', 'drafts');
  missingDatabaseRead = await client.readIndexedDb('nowhere', 'notes');
  databasesAfterTheReads = await pageOf(client).evaluate(async () => (await indexedDB.databases()).map((database) => database.name));
  await client.close();
}, 60_000);

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe('what the reference client writes before the app loads', () => {
  it('is found by the app: the tab, the cookie and the database it opens', () => {
    expect(foundByTheApp).toEqual({ draft: 'half-written', cookie: 'theme=light', notes: ['buy milk'] });
  });

  it('is read back: sessionStorage as a map, a store as its records', () => {
    expect(sessionStorageRead).toEqual({ draft: 'half-written' });
    expect(notesRead).toEqual([{ id: 'n1', text: 'buy milk' }]);
  });

  it('reads no record from a store or a database that does not exist, and creates none', () => {
    expect(missingStoreRead).toEqual([]);
    expect(missingDatabaseRead).toEqual([]);
    expect(databasesAfterTheReads).toEqual(['bench']);
  });
});
