import { afterEach, describe, expect, it } from 'vitest';
import { Drivers } from '../../src/drivers/drivers';
import { browserDriver, forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { forgetDeclaredViews, declaredViews } from '../../src/core/declared-views';
import { Systems, storageKey } from '../../src/index';
import { KeptNow } from '../../src/core/delta';
import { withoutSecrets } from '../../src/core/sensitive-values';
import type { BrowserClient } from '../../src/browser/browser-client';

interface CartLine {
  readonly sku: string;
  readonly quantity: number;
}

interface KeptByTheBrowser {
  readonly local: Record<string, string>;
  readonly session: Record<string, string>;
  readonly cookies: Record<string, string>;
}

function browserKeeping(initial: Record<string, string> = {}, options: { seeds?: boolean } = {}): Record<string, string> {
  return browserKeepingAll({ local: initial }, options).local;
}

function browserKeepingAll(initial: Partial<KeptByTheBrowser> = {}, options: { seeds?: boolean } = {}): KeptByTheBrowser {
  const kept: KeptByTheBrowser = { local: { ...initial.local }, session: { ...initial.session }, cookies: { ...initial.cookies } };
  const seeding =
    options.seeds === false
      ? {}
      : {
          async seedLocalStorage(entries: Record<string, string>) {
            Object.assign(kept.local, entries);
          },
          async seedSessionStorage(entries: Record<string, string>) {
            Object.assign(kept.session, entries);
          },
          async seedCookie(name: string, value: string) {
            kept.cookies[name] = value;
          },
        };
  const client: BrowserClient = {
    async open() {},
    async navigate() {},
    async currentUrl() {
      return '/';
    },
    async readLocalStorage() {
      return { ...kept.local };
    },
    async readSessionStorage() {
      return { ...kept.session };
    },
    async readCookies() {
      return { ...kept.cookies };
    },
    ...seeding,
    async snapshot(projection) {
      return { subject: projection.subject, items: [] };
    },
    async isVisible() {
      return false;
    },
    async click() {},
    async fill() {},
    async select() {},
    async close() {},
  };
  useDrivers({ browser: Drivers.browser(client) });
  return kept;
}

const shopStorage = () =>
  Systems.BrowserStorage.create({
    name: 'storage:shop',
    area: 'localStorage',
    keys: { cart: storageKey<CartLine[]>('cart'), theme: storageKey<string>('pref.theme', { format: 'text' }) },
  });

afterEach(() => {
  forgetDrivers();
  forgetDeclaredViews();
});

describe('a browser storage declared as a system', () => {
  it('belongs to the storage family under the name it declares', () => {
    const storage = shopStorage();

    expect(storage.name).toBe('storage:shop');
    expect(storage.family).toBe('storage');
  });

  it('is registered like every declared view, so the run knows it', () => {
    const storage = shopStorage();

    expect(declaredViews().map(({ view }) => view)).toContain(storage);
  });

  it('leaves the watch of unchecked writes when it says so, like a database view', () => {
    const preferences = Systems.BrowserStorage.create({ name: 'storage:prefs', area: 'localStorage', keys: {}, watchUnassertedWrites: false });

    expect(declaredViews().find(({ view }) => view === preferences)?.watchUnassertedWrites).toBe(false);
  });

  it('names each key after its view, as a table is named after its database', () => {
    expect(shopStorage().keys.cart.name).toBe('storage:shop.cart');
  });

  it('writes a value as JSON under the key it declares', async () => {
    const kept = browserKeeping();

    await shopStorage().keys.cart.write([{ sku: 'oak-chair', quantity: 2 }]);

    expect(JSON.parse(kept['cart'] ?? 'null')).toEqual([{ sku: 'oak-chair', quantity: 2 }]);
  });

  it('writes a text key as the text itself', async () => {
    const kept = browserKeeping();

    await shopStorage().keys.theme.write('dark');

    expect(kept['pref.theme']).toBe('dark');
  });

  it('reads back the value the browser keeps, decoded', async () => {
    browserKeeping({ cart: '[{"sku":"oak-chair","quantity":2}]' });

    await expect(shopStorage().keys.cart.read()).resolves.toEqual([{ sku: 'oak-chair', quantity: 2 }]);
  });

  it('reads an absent key as undefined, never as an empty value it would invent', async () => {
    browserKeeping();

    await expect(shopStorage().keys.cart.read()).resolves.toBeUndefined();
  });

  it('fails on a stored value that is not JSON, naming the view, the key and the start of the text', async () => {
    browserKeeping({ cart: 'oak-chair x2' });

    await expect(shopStorage().keys.cart.read()).rejects.toThrow(/storage:shop.*"cart".*oak-chair x2/su);
  });

  it('never quotes an unreadable value that opens like JSON, which may hold a secret', async () => {
    browserKeeping({ cart: '{"password":hunter2}' });

    await expect(shopStorage().keys.cart.read()).rejects.toThrow(expect.objectContaining({ message: expect.not.stringContaining('hunter2') }));
  });

  it('says nothing changed since its mark while the browser keeps the same value under its key', async () => {
    browserKeeping({ cart: '[{"sku":"oak-chair","quantity":2}]' });
    const cart = shopStorage().keys.cart;

    const mark = await cart.mark();

    await expect(cart.since(mark)).resolves.toBeUndefined();
  });

  it('says what the browser keeps now once its key was written since its mark', async () => {
    const kept = browserKeeping({ cart: '[{"sku":"oak-chair","quantity":2}]' });
    const cart = shopStorage().keys.cart;

    const mark = await cart.mark();
    kept['cart'] = '[{"sku":"oak-chair","quantity":3}]';

    await expect(cart.since(mark)).resolves.toEqual(new KeptNow([{ sku: 'oak-chair', quantity: 3 }]));
  });

  it('says it keeps nothing now once its key was removed since its mark', async () => {
    const kept = browserKeeping({ cart: '[{"sku":"oak-chair","quantity":2}]' });
    const cart = shopStorage().keys.cart;

    const mark = await cart.mark();
    delete kept['cart'];

    await expect(cart.since(mark)).resolves.toEqual(new KeptNow(undefined));
  });

  it('says nothing changed when another key was written since its mark', async () => {
    const kept = browserKeeping({ cart: '[{"sku":"oak-chair","quantity":2}]' });
    const cart = shopStorage().keys.cart;

    const mark = await cart.mark();
    kept['pref.theme'] = 'dark';

    await expect(cart.since(mark)).resolves.toBeUndefined();
  });

  it('is read as it stands whatever its mark froze, as a state the browser keeps', async () => {
    const kept = browserKeeping();
    const cart = shopStorage().keys.cart;

    await cart.mark();
    kept['cart'] = '[{"sku":"oak-chair","quantity":3}]';

    expect(cart.keptByTheBrowser).toBe(true);
    expect(cart.form).toBe('state');
    await expect(cart.read()).resolves.toEqual([{ sku: 'oak-chair', quantity: 3 }]);
  });

  // The watch of unchecked writes takes a fingerprint before and after the When: only a change of the key may move it.
  it('changes its fingerprint when its key is written, and keeps it when another key moves', async () => {
    const kept = browserKeeping({ cart: '[]' });
    const cart = shopStorage().keys.cart;

    const before = await cart.fingerprint();
    kept['pref.theme'] = 'dark';
    const afterAnotherKey = await cart.fingerprint();
    kept['cart'] = '[{"sku":"oak-chair","quantity":1}]';
    const afterItsKey = await cart.fingerprint();

    expect(afterAnotherKey).toBe(before);
    expect(afterItsKey).not.toBe(before);
  });

  it('tells a key removed from a key never written by its fingerprint', async () => {
    const kept = browserKeeping({ cart: '' });
    const cart = shopStorage().keys.cart;

    const emptied = await cart.fingerprint();
    delete kept['cart'];

    expect(await cart.fingerprint()).not.toBe(emptied);
  });

  it('says which method the browser client lacks when it cannot write the storage', async () => {
    browserKeeping({}, { seeds: false });

    await expect(shopStorage().keys.cart.write([])).rejects.toThrow(/seedLocalStorage\(\)/u);
  });

  it('is not declared without a name or keys', () => {
    expect(() => new (class extends (Systems.BrowserStorage as never as new () => object) {})()).toThrow(/Systems\.BrowserStorage\.with/u);
  });
});

describe('the other areas a browser storage declares', () => {
  const tabStorage = () => Systems.BrowserStorage.create({ name: 'storage:tab', area: 'sessionStorage', keys: { draft: storageKey<string>('bench.draft', { format: 'text' }) } });
  const cookieJar = () => Systems.BrowserStorage.create({ name: 'storage:cookies', area: 'cookies', keys: { theme: storageKey<string>('bench.theme', { format: 'text' }) } });

  it('writes and reads sessionStorage, leaving localStorage alone', async () => {
    const kept = browserKeepingAll();

    await tabStorage().keys.draft.write('half-written');

    expect(kept.session).toEqual({ 'bench.draft': 'half-written' });
    expect(kept.local).toEqual({});
    await expect(tabStorage().keys.draft.read()).resolves.toBe('half-written');
  });

  it('writes and reads a cookie that is not a session', async () => {
    const kept = browserKeepingAll({ cookies: { other: 'kept' } });

    await cookieJar().keys.theme.write('dark');

    expect(kept.cookies).toEqual({ other: 'kept', 'bench.theme': 'dark' });
    await expect(cookieJar().keys.theme.read()).resolves.toBe('dark');
  });

  it('names the method of its own area the client lacks', async () => {
    browserKeepingAll({}, { seeds: false });

    await expect(tabStorage().keys.draft.write('x')).rejects.toThrow(/seedSessionStorage\(\)/u);
    await expect(cookieJar().keys.theme.write('x')).rejects.toThrow(/seedCookie\(\)/u);
  });
});

describe('a value the browser keeps under a secret name', () => {
  it('leaves shown a text that reads like it, where no name makes that text a secret', async () => {
    browserKeepingAll({ cookies: { consentCookie: 'accepted' } });

    await browserDriver().cookies().since(null);

    expect(withoutSecrets({ status: 'accepted' })).toEqual({ status: 'accepted' });
  });
});

describe('a storage declared in an area that does not exist', () => {
  it('is refused with the areas there are', () => {
    expect(() => Systems.BrowserStorage.create({ name: 'storage:old', area: 'local' as never, keys: {} })).toThrow(
      'The storage "storage:old" declares the area "local", which does not exist. Write localStorage, sessionStorage or cookies.',
    );
  });
});
