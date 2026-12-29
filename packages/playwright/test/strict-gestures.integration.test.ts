import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { PlaywrightBrowserClient } from '../src/playwright-browser-client';

// A cart with two lines, each with its own Remove, a Checkout kept twice for two screen sizes, and a password field
// beside the button that shows it.
const PAGE = `<!doctype html><html><body>
  <ul>
    <li>Lamp <button>Remove</button></li>
    <li>Chair <button>Remove</button></li>
  </ul>
  <button class="checkout desktop">Checkout</button>
  <button class="checkout mobile" style="display:none">Checkout</button>
  <label for="password">Password</label> <input id="password" type="password">
  <button aria-label="Show password">👁</button>
  <label for="name">Name</label> <input id="name">
  <input id="drawn" aria-label="Notifications" style="position:absolute;opacity:0;width:0;height:0;padding:0;border:0">
  <div class="slot">A</div><div class="slot">B</div><div class="photo" draggable="true">Photo</div>
  <p class="notice" hidden>Saved yesterday</p><p class="notice">Saved</p>
  <table class="orders" hidden><tr><td>A-1</td></tr></table>
  <p id="done" style="min-height:1em"></p>
  <label for="size">Size</label> <select id="size" multiple><option value="1">2</option><option value="2">Two</option><option value="3">Three</option></select>
  <script>
    for (const button of document.querySelectorAll('button')) {
      button.onclick = () => (document.getElementById('done').textContent = button.className || button.textContent);
    }
  </script>
</body></html>`;

const remove: Adapters.SerializedLocator = { kind: 'role', role: 'button', name: 'Remove' };
const checkout: Adapters.SerializedLocator = { kind: 'css', value: 'button.checkout' };
const text = { selectKind: 'css' as const, data: '(element) => ({ text: element.textContent })', mode: 'state' as const, capture: false };
const notices = { ...text, subject: 'notices', select: '.notice' };
const drawn = { ...text, subject: 'drawn', select: '#drawn', data: '(element) => ({ label: element.getAttribute("aria-label") })' };
const done = { subject: 'done', select: '#done', selectKind: 'css' as const, data: '(element) => ({ text: element.textContent })', mode: 'state' as const, capture: false };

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

describe('the reference client, on a locator that finds several elements', () => {
  it('counts the elements a locator finds on screen, a hidden one left out', async () => {
    expect(await client.countVisible(remove)).toBe(2);
    expect(await client.countVisible(checkout)).toBe(1);
  });

  // Acting on the first would make the test depend on the order the page shows its lines in.
  it('acts on none of several visible elements', async () => {
    await expect(client.click(remove)).rejects.toThrow(/strict mode violation/);

    expect((await client.snapshot(done)).items).toEqual([{ text: '' }]);
  });

  // A copy kept hidden for another screen size cannot be clicked: the visible one is the only one the user can reach.
  it('waits for none of several visible elements', async () => {
    await expect(client.waitFor(remove)).rejects.toThrow(/strict mode violation/);
  });

  it('drops onto none of several places its destination finds', async () => {
    await expect(client.dragTo({ kind: 'css', value: '.photo' }, { kind: 'css', value: '.slot' })).rejects.toThrow(/strict mode violation/);
  });

  // Focus asks no box: a control drawn over, its own input kept hidden, takes it all the same.
  it('gives focus to a control whose input is hidden', async () => {
    await client.focus({ kind: 'label', value: 'Notifications' });

    expect(await client.countVisible({ kind: 'label', value: 'Notifications' })).toBe(0);
  });

  it('acts on the one visible element, whatever copies are hidden', async () => {
    await client.click(checkout);

    expect((await client.snapshot(done)).items).toEqual([{ text: 'checkout desktop' }]);
  });
});

describe('the reference client, on a field found by its label', () => {
  // A label often runs on, a price or a hint after it: a part of it is enough to find the field.
  it('finds a field by a part of its label', async () => {
    expect(await client.countVisible({ kind: 'label', value: 'Nam' })).toBe(1);
  });

  // By a part, "Password" also finds the button that shows it: the gesture refuses to choose.
  it('acts on none of the elements a part of a label finds', async () => {
    await expect(client.fill({ kind: 'label', value: 'Password' }, 'secret')).rejects.toThrow(/strict mode violation/);
  });

  it('finds the whole label when asked to, the field alone', async () => {
    await client.fill({ kind: 'label', value: 'Password', exact: true }, 'secret');

    expect(await client.countVisible({ kind: 'label', value: 'Password', exact: true })).toBe(1);
    expect((await client.snapshot({ ...done, subject: 'password', select: '#password', data: '(element) => ({ value: element.value })' })).items).toEqual([{ value: 'secret' }]);
  });
});

describe('the reference client, reading what a projection finds', () => {
  // A copy the page keeps hidden is not shown: read first, it would pass for what the user sees.
  it('reads the elements the browser displays, a hidden one left out', async () => {
    expect((await client.snapshot(notices)).items).toEqual([{ text: 'Saved' }]);
  });

  it('reads nothing of an element the browser does not display', async () => {
    expect((await client.snapshot(drawn)).items).toEqual([]);
  });

  it('reads the elements a projection tells shown by its own rule, in place of what the browser displays', async () => {
    const whateverShows = { ...drawn, shownWhen: '() => true' };
    const noneShows = { ...notices, shownWhen: '() => false' };

    expect((await client.snapshot(whateverShows)).items).toEqual([{ label: 'Notifications' }]);
    expect((await client.snapshot(noneShows)).items).toEqual([]);
  });

  it('reads no row of a table the browser does not display', async () => {
    expect((await client.snapshot({ ...text, subject: 'orders', select: '.orders', items: 'tr' })).items).toEqual([]);
  });

  it('sees shown a scope one of whose elements is displayed, whichever comes first in the page', async () => {
    expect(await client.isVisible(notices)).toBe(true);
    expect(await client.isVisible({ ...text, subject: 'orders', select: '.orders', items: 'tr' })).toBe(false);
  });
});

describe('an option of a list asked by one text', () => {
  const size: Adapters.SerializedLocator = { kind: 'css', value: '#size' };
  const chosen = { subject: 'chosen', select: '#size', selectKind: 'css' as const, data: '(element) => ({ values: Array.from(element.selectedOptions).map((option) => option.value) })', mode: 'state' as const, capture: false };

  it('is the one of that value, before one of that label', async () => {
    await client.navigate('/');

    await client.select(size, '2');

    expect((await client.snapshot(chosen)).items).toEqual([{ values: ['2'] }]);
  });

  it('is found by its label where no value is that text, in a list of several too', async () => {
    await client.navigate('/');

    await client.select(size, ['Three', '2']);

    expect((await client.snapshot(chosen)).items).toEqual([{ values: ['2', '3'] }]);
  });

  it('is still the one asked when the list is filled again before it can be chosen', async () => {
    await client.navigate('/');
    const page = (client as unknown as { page: import('playwright').Page }).page;
    await page.evaluate(() => {
      const list = document.getElementById('size') as HTMLSelectElement;
      list.disabled = true;
      setTimeout(() => {
        list.prepend(new Option('Zero', '0'));
        list.disabled = false;
      }, 300);
    });

    await client.select(size, ['3']);

    expect((await client.snapshot(chosen)).items).toEqual([{ values: ['3'] }]);
  });
});
