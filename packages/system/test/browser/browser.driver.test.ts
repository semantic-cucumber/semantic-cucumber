import { afterEach, describe, expect, it } from 'vitest';
import { BrowserDriver, isPageJournal } from '../../src/browser/browser.driver';
import { useDrivers, forgetDrivers, browserDriver } from '../../src/drivers/driver-registry';
import type { BrowserClient, DomProjection, DomApparition, SerializedLocator } from '../../src/browser/browser-client';

function fakeClient(
  snapshots: Record<string, DomApparition> = {},
  visibles: Record<string, boolean> = {},
  storage: Record<string, string> = {},
  cookies: Record<string, string> = {},
) {
  let emit: ((apparition: DomApparition) => void) | null = null;
  let installed: readonly DomProjection[] = [];
  let opens = 0;
  let closed = false;
  let url = '/';
  const clicks: SerializedLocator[] = [];
  const fills: { locator: SerializedLocator; value: string }[] = [];
  const selects: { locator: SerializedLocator; option: string | readonly string[] }[] = [];

  const client: BrowserClient = {
    async open(journals, onApparition) {
      opens += 1;
      installed = journals;
      emit = onApparition;
    },
    async navigate(to) {
      url = to;
    },
    async currentUrl() {
      return url;
    },
    async readLocalStorage() {
      return storage;
    },
    async readCookies() {
      return cookies;
    },
    async snapshot(projection) {
      return snapshots[projection.subject] ?? { subject: projection.subject, items: [] };
    },
    async isVisible(projection) {
      return visibles[projection.subject] ?? false;
    },
    async click(locator) {
      clicks.push(locator);
    },
    async fill(locator, value) {
      fills.push({ locator, value });
    },
    async select(locator, option) {
      selects.push({ locator, option });
    },
    async close() {
      closed = true;
    },
  };

  const appear = (subject: string, items: unknown[], capture?: string): void =>
    emit?.({ subject, items, capture });
  return {
    client,
    appear,
    opens: () => opens,
    installed: () => installed,
    wasClosed: () => closed,
    urlNow: () => url,
    clicks: () => clicks,
    fills: () => fills,
    selects: () => selects,
  };
}

const journal = (subject: string): DomProjection => ({
  subject,
  select: '.toast',
  selectKind: 'css',
  data: '(el) => el',
  mode: 'journal',
  capture: false,
});

describe('BrowserDriver', () => {
  // An observer set after the act would miss the toast it showed, and two openings would double every apparition.
  it('opens the browser only once, even when called several times', async () => {
    const { client, opens } = fakeClient();
    const driver = BrowserDriver.of(client);

    await driver.watch();
    await driver.watch();

    expect(opens()).toBe(1);
  });

  it('opens the browser again once an opening failed, instead of handing back the failure', async () => {
    const { client, opens } = fakeClient();
    const open = client.open.bind(client);
    let refusals = 1;
    const driver = BrowserDriver.of({
      ...client,
      async open(journals, onApparition) {
        if (refusals-- > 0) throw new Error('no browser installed');
        await open(journals, onApparition);
      },
    });
    await expect(driver.watch()).rejects.toThrow('no browser installed');

    await driver.watch();

    expect(opens()).toBe(1);
  });

  // A missed toaster cannot be caught up, so journal projections are installed on opening. A state projection is
  // read again on demand, nothing to install beforehand.
  it('installs the registered journal projections, and only those', async () => {
    const { client, installed } = fakeClient();
    const driver = BrowserDriver.of(client);
    driver.register(journal('layout::toasts'));
    driver.register({ subject: 'order::products', select: '[data-sku]', selectKind: 'css', data: '(el) => el', mode: 'state', capture: false });

    await driver.watch();

    expect(installed().map((projection) => projection.subject)).toEqual(['layout::toasts']);
  });

  describe('a subject as a journal slice', () => {
    it('returns only the objects that appeared since the mark', async () => {
      const { client, appear } = fakeClient();
      const driver = BrowserDriver.of(client);
      await driver.watch();
      appear('layout::toasts', [{ product: 'prod-1' }]);

      const toasts = driver.journal('layout::toasts');
      const mark = await toasts.mark();
      appear('layout::toasts', [{ product: 'prod-2' }]);

      expect(await toasts.since(mark)).toEqual([{ product: 'prod-2' }]);
    });

    it('flattens the objects of one apparition', async () => {
      const { client, appear } = fakeClient();
      const driver = BrowserDriver.of(client);
      await driver.watch();

      const toasts = driver.journal('layout::toasts');
      const mark = await toasts.mark();
      appear('layout::toasts', [{ product: 'prod-1' }, { product: 'prod-2' }]);

      expect(await toasts.since(mark)).toEqual([{ product: 'prod-1' }, { product: 'prod-2' }]);
    });

    it('ignores what appears under another subject', async () => {
      const { client, appear } = fakeClient();
      const driver = BrowserDriver.of(client);
      await driver.watch();

      const toasts = driver.journal('layout::toasts');
      const mark = await toasts.mark();
      appear('layout::modals', [{ open: true }]);

      expect(await toasts.since(mark)).toEqual([]);
    });

    it('is named after the subject, prefixed by the surface', () => {
      const { client } = fakeClient();

      expect(BrowserDriver.of(client).journal('layout::toasts').name).toBe('dom:layout::toasts');
    });

    // The proof shown next to the projected object, never the assertion itself.
    it('exposes the capture of the last apparition of the subject', async () => {
      const { client, appear } = fakeClient();
      const driver = BrowserDriver.of(client);
      await driver.watch();

      const toasts = driver.journal('layout::toasts') as unknown as { capture(): string | undefined };
      appear('layout::toasts', [{ product: 'prod-1' }], 'data:image/png;base64,AAA');
      appear('layout::toasts', [{ product: 'prod-2' }], 'data:image/png;base64,BBB');

      expect(toasts.capture()).toBe('data:image/png;base64,BBB');
    });

    it('returns an undefined capture when no apparition carries one', async () => {
      const { client, appear } = fakeClient();
      const driver = BrowserDriver.of(client);
      await driver.watch();

      const toasts = driver.journal('layout::toasts') as unknown as { capture(): string | undefined };
      appear('layout::toasts', [{ product: 'prod-1' }]);

      expect(toasts.capture()).toBeUndefined();
    });

    // Emptying during an observation fails the delta rather than falsifying it.
    it('refuses to measure when the collector was emptied in between', async () => {
      const { client, appear } = fakeClient();
      const driver = BrowserDriver.of(client);
      await driver.watch();
      appear('layout::toasts', [{}]);

      const toasts = driver.journal('layout::toasts');
      const mark = await toasts.mark();
      driver.reset();

      await expect(toasts.since(mark)).rejects.toThrowError(/cleared during the observation/);
    });
  });

  it('collects every apparition, all subjects together', async () => {
    const { client, appear } = fakeClient();
    const driver = BrowserDriver.of(client);
    await driver.watch();

    appear('layout::toasts', [{ a: 1 }]);
    appear('layout::modals', [{ b: 2 }]);

    expect(driver.collected()).toHaveLength(2);
  });

  it('navigates and returns the current url through the client', async () => {
    const { client } = fakeClient();
    const driver = BrowserDriver.of(client);

    await driver.navigate('/warehouse/w-1');

    expect(await driver.currentUrl()).toBe('/warehouse/w-1');
  });

  it('delegates the click to the client, with the semantic locator', async () => {
    const { client, clicks } = fakeClient();
    const driver = BrowserDriver.of(client);
    const locator: SerializedLocator = { kind: 'role', role: 'button', name: 'Configure' };

    await driver.click(locator);

    expect(clicks()).toEqual([locator]);
  });

  it('delegates the input to the client, with the locator and the value', async () => {
    const { client, fills } = fakeClient();
    const driver = BrowserDriver.of(client);
    const locator: SerializedLocator = { kind: 'label', value: 'Nom' };

    await driver.fill(locator, 'Alice');

    expect(fills()).toEqual([{ locator, value: 'Alice' }]);
  });

  it('delegates the option choice to the client, the select verb', async () => {
    const { client, selects } = fakeClient();
    const driver = BrowserDriver.of(client);
    const locator: SerializedLocator = { kind: 'testId', value: 'delivery-option' };

    await driver.select(locator, 'EXPRESS');

    expect(selects()).toEqual([{ locator, option: 'EXPRESS' }]);
  });

  describe('the state read as a snapshot', () => {
    const projection: DomProjection = {
      subject: 'warehouse::products',
      select: '[data-sku]',
      selectKind: 'css',
      data: '(el) => el',
      mode: 'state',
      capture: false,
    };

    // A state is read on demand: the projection runs NOW in the page.
    it('reads the projection again on every measure, without a mark', async () => {
      const { client } = fakeClient({
        'warehouse::products': { subject: 'warehouse::products', items: [{ id: 'prod-1' }, { id: 'prod-2' }] },
      });
      const state = BrowserDriver.of(client).state(projection);

      expect(await state.since(await state.mark())).toEqual([{ id: 'prod-1' }, { id: 'prod-2' }]);
    });

    it('carries the "state" shape and is named after the prefixed subject', () => {
      const { client } = fakeClient();
      const state = BrowserDriver.of(client).state(projection);

      expect(state.form).toBe('state');
      expect(state.name).toBe('dom:warehouse::products');
    });

    // An absent section gives an empty slice, which is what `none()` confirms.
    it('returns an empty slice when the projection finds nothing', async () => {
      const { client } = fakeClient();
      const state = BrowserDriver.of(client).state(projection);

      expect(await state.since(await state.mark())).toEqual([]);
    });

    it('tells an element shown from what it just read of it, which holds only what is on screen', async () => {
      const { client } = fakeClient({ 'warehouse::products': { subject: 'warehouse::products', items: [{ id: 'prod-1' }] } }, { 'warehouse::products': false });
      const state = BrowserDriver.of(client).state(projection);

      await state.since(await state.mark());

      expect(await state.visible!()).toBe(true);
    });

    it('tells an element hidden when it reads nothing of it', async () => {
      const { client } = fakeClient({}, { 'warehouse::products': true });
      const state = BrowserDriver.of(client).state(projection);

      await state.since(await state.mark());

      expect(await state.visible!()).toBe(false);
    });

    it('reads the element to tell whether it is shown, when nothing was read of it yet', async () => {
      const { client } = fakeClient({ 'warehouse::products': { subject: 'warehouse::products', items: [{ id: 'prod-1' }] } });
      const state = BrowserDriver.of(client).state(projection);

      expect(await state.visible!()).toBe(true);
    });

    // Rows are read inside a scope, which is on screen before it has any: the client tells whether the scope is.
    it('asks the client whether the scope of a list of items is shown', async () => {
      const { client } = fakeClient({ 'warehouse::products': { subject: 'warehouse::products', items: [{ id: 'prod-1' }] } }, { 'warehouse::products': false });
      const state = BrowserDriver.of(client).state({ ...projection, items: 'tr' });

      await state.since(await state.mark());

      expect(await state.visible!()).toBe(false);
    });

    it('keeps visible a list shown without rows: an empty table is still on screen', async () => {
      const { client } = fakeClient({}, { 'warehouse::products': true });
      const state = BrowserDriver.of(client).state({ ...projection, items: 'tr' });

      const items = await state.since(await state.mark());

      expect([items, await state.visible!()]).toEqual([[], true]);
    });

    it('exposes the capture of the last snapshot read', async () => {
      const { client } = fakeClient({
        'warehouse::products': { subject: 'warehouse::products', items: [{}], capture: 'data:image/png;base64,ZZZ' },
      });
      const state = BrowserDriver.of(client).state(projection);

      await state.since(await state.mark());

      expect(state.capture()).toBe('data:image/png;base64,ZZZ');
    });
  });

  it('closes the client it was given', async () => {
    const { client, wasClosed } = fakeClient();

    await BrowserDriver.of(client).close();

    expect(wasClosed()).toBe(true);
  });

  describe('the persisted state (storage)', () => {
    it('projects localStorage into one { key, value } row per entry', async () => {
      const { client } = fakeClient({}, {}, { 'pref.theme': 'dark', 'pref.density': 'compact' });
      const observable = BrowserDriver.of(client).localStorage();

      const rows = await observable.since(await observable.mark());

      expect(rows).toEqual([
        { key: 'pref.theme', value: 'dark' },
        { key: 'pref.density', value: 'compact' },
      ]);
    });

    it('names its observable dom:storage', () => {
      const { client } = fakeClient();
      expect(BrowserDriver.of(client).localStorage().name).toBe('dom:storage');
    });

    it('throws a clear sentence when the client does not read the storage', async () => {
      const { client } = fakeClient();
      const withoutStorage: BrowserClient = { ...client, readLocalStorage: undefined };
      const observable = BrowserDriver.of(withoutStorage).localStorage();

      await expect(observable.since(await observable.mark())).rejects.toThrow(/readLocalStorage/);
    });
  });

  describe('the state of the tab (session storage)', () => {
    const tabClient = (entries: Record<string, string>): BrowserClient => ({
      ...fakeClient({}, {}, { kept: 'across tabs' }).client,
      readSessionStorage: async () => entries,
    });

    it('projects sessionStorage into one { key, value } row per entry', async () => {
      const observable = BrowserDriver.of(tabClient({ 'checkout.step': 'address' })).sessionStorage();

      const rows = await observable.since(await observable.mark());

      expect(rows).toEqual([{ key: 'checkout.step', value: 'address' }]);
    });

    it('names its observable apart from localStorage', () => {
      expect(BrowserDriver.of(tabClient({})).sessionStorage().name).toBe('dom:sessionStorage');
    });

    it('throws a clear sentence when the client does not read it', async () => {
      const observable = BrowserDriver.of(fakeClient().client).sessionStorage();

      await expect(observable.since(await observable.mark())).rejects.toThrow(/readSessionStorage\(\).*Browser\.sessionStorage/);
    });
  });

  describe('the cookies (session)', () => {
    it('projects the cookies into one { name, value } row per cookie', async () => {
      const { client } = fakeClient({}, {}, {}, { auth: 'alice' });
      const observable = BrowserDriver.of(client).cookies();

      const rows = await observable.since(await observable.mark());

      expect(rows).toEqual([{ name: 'auth', value: 'alice' }]);
    });

    it('names its observable dom:cookies', () => {
      const { client } = fakeClient();
      expect(BrowserDriver.of(client).cookies().name).toBe('dom:cookies');
    });

    it('throws a clear sentence when the client does not read the cookies', async () => {
      const { client } = fakeClient();
      const withoutCookies: BrowserClient = { ...client, readCookies: undefined };
      const observable = BrowserDriver.of(withoutCookies).cookies();

      await expect(observable.since(await observable.mark())).rejects.toThrow(/readCookies/);
    });
  });

  describe('the auto-reset of the page state (between scenarios)', () => {
    it('resetState delegates to the client reset', async () => {
      let resets = 0;
      const { client } = fakeClient();
      const withReset: BrowserClient = { ...client, reset: async () => void (resets += 1) };

      await BrowserDriver.of(withReset).resetState();

      expect(resets).toBe(1);
    });

    it('resetState does nothing when the client does not implement reset', async () => {
      const { client } = fakeClient();
      await expect(BrowserDriver.of(client).resetState()).resolves.toBeUndefined();
    });
  });

  describe('journal (memoized per subject)', () => {
    // The observation tracks reads by instance identity: the watched instance (declared journal) and the asserted one
    // (Layout.toasts in a Then) must be the SAME, or an asserted toast counts as an effect never read.
    it('returns the same observable for a given subject', () => {
      const driver = BrowserDriver.of(fakeClient().client);
      expect(driver.journal('layout::toasts')).toBe(driver.journal('layout::toasts'));
    });

    it('returns distinct observables for distinct subjects', () => {
      const driver = BrowserDriver.of(fakeClient().client);
      expect(driver.journal('layout::toasts')).not.toBe(driver.journal('warehouse::section'));
    });
  });
});

describe('browserDriver (registry)', () => {
  afterEach(() => forgetDrivers());

  it('throws, naming the system, when no driver is plugged in', () => {
    expect(() => browserDriver()).toThrowError(/a browser \(the pages observe the DOM\)/);
  });

  it('returns the injected driver', () => {
    const { client } = fakeClient();
    const driver = BrowserDriver.of(client);
    useDrivers({ browser: driver });

    expect(browserDriver()).toBe(driver);
  });
});

describe('the gestures of the browser driver', () => {
  afterEach(() => forgetDrivers());

  // `press` goes to the client keyboard, on the focused element.
  it('delegates press() to the client', async () => {
    const { client } = fakeClient();
    const pressed: string[] = [];
    const withPress: BrowserClient = { ...client, press: async (key) => void pressed.push(key) };

    await BrowserDriver.of(withPress).press('Escape');

    expect(pressed).toEqual(['Escape']);
  });

  // press() is an optional facet of the client: without it, a clear sentence rather than silence.
  it('throws a clear sentence when the client does not implement press()', async () => {
    const { client } = fakeClient();

    await expect(BrowserDriver.of(client).press('Enter')).rejects.toThrow(/press/);
  });

  it('delegates check/uncheck/hover/focus to the client', async () => {
    const { client } = fakeClient();
    const target: SerializedLocator = { kind: 'role', role: 'checkbox', name: 'Done x' };
    const calls: string[] = [];
    const rich: BrowserClient = {
      ...client,
      check: async () => void calls.push('check'),
      uncheck: async () => void calls.push('uncheck'),
      hover: async () => void calls.push('hover'),
      focus: async () => void calls.push('focus'),
    };
    const driver = BrowserDriver.of(rich);

    await driver.check(target);
    await driver.uncheck(target);
    await driver.hover(target);
    await driver.focus(target);

    expect(calls).toEqual(['check', 'uncheck', 'hover', 'focus']);
  });

  it('throws a clear sentence when the client does not implement check()/hover()/focus()', async () => {
    const { client } = fakeClient();
    const target: SerializedLocator = { kind: 'role', role: 'checkbox', name: 'Done x' };

    await expect(BrowserDriver.of(client).check(target)).rejects.toThrow(/check/);
    await expect(BrowserDriver.of(client).hover(target)).rejects.toThrow(/hover/);
    await expect(BrowserDriver.of(client).focus(target)).rejects.toThrow(/focus/);
  });

  it('delegates waitFor() to the client, with the locator', async () => {
    const { client } = fakeClient();
    const awaited: SerializedLocator[] = [];
    const target: SerializedLocator = { kind: 'role', role: 'button', name: 'Run' };

    await BrowserDriver.of({ ...client, waitFor: async (locator) => void awaited.push(locator) }).waitFor(target);

    expect(awaited).toEqual([target]);
  });

  it('throws a clear sentence when the client does not implement waitFor()', async () => {
    const { client } = fakeClient();

    await expect(BrowserDriver.of(client).waitFor({ kind: 'role', role: 'button', name: 'Run' })).rejects.toThrow('The browser client does not implement waitFor(): the `actor.waitFor` gesture requires it.');
  });

  it('delegates clear() to the client, with the locator', async () => {
    const { client } = fakeClient();
    const cleared: SerializedLocator[] = [];
    const target: SerializedLocator = { kind: 'label', value: 'Assignee' };
    const withClear: BrowserClient = { ...client, clear: async (locator) => void cleared.push(locator) };

    await BrowserDriver.of(withClear).clear(target);

    expect(cleared).toEqual([target]);
  });

  it('throws a clear sentence when the client does not implement clear()', async () => {
    const { client } = fakeClient();
    const target: SerializedLocator = { kind: 'label', value: 'Assignee' };

    await expect(BrowserDriver.of(client).clear(target)).rejects.toThrow(/clear/);
  });

  // dragTo is the first BINARY verb: two locators, source then destination, in that order.
  it('delegates dragTo() to the client, with the source and the destination', async () => {
    const { client } = fakeClient();
    const dragged: { source: SerializedLocator; destination: SerializedLocator }[] = [];
    const source: SerializedLocator = { kind: 'role', role: 'listitem', name: 'Ranger le bureau' };
    const destination: SerializedLocator = { kind: 'testId', value: 'group-Done' };
    const withDrag: BrowserClient = {
      ...client,
      dragTo: async (from, to) => void dragged.push({ source: from, destination: to }),
    };

    await BrowserDriver.of(withDrag).dragTo(source, destination);

    expect(dragged).toEqual([{ source, destination }]);
  });

  it('throws a clear sentence when the client does not implement dragTo()', async () => {
    const { client } = fakeClient();
    const target: SerializedLocator = { kind: 'testId', value: 'group-Done' };

    await expect(BrowserDriver.of(client).dragTo(target, target)).rejects.toThrow(/dragTo/);
  });
});

describe('BrowserDriver — presence on screen', () => {
  const screenOf = (observable: unknown) => (observable as { screen?: { projection?: DomProjection } }).screen;

  it('gives its projection to a journal obtained before its page registers it', () => {
    const driver = BrowserDriver.of(fakeClient().client);
    const toasts = driver.journal('layout::toasts');
    driver.register(journal('layout::toasts'));
    expect(screenOf(toasts)?.projection?.select).toBe('.toast');
  });

  it('carries its projection on a DOM state', () => {
    const driver = BrowserDriver.of(fakeClient().client);
    const state = { ...journal('/tasks::taskList'), mode: 'state' as const };
    expect(screenOf(driver.state(state))?.projection).toBe(state);
  });

  it('counts the route as displayed, with no element to point at', () => {
    expect(screenOf(BrowserDriver.of(fakeClient().client).route())).toEqual({});
  });

  it('leaves storage and cookies off screen', () => {
    const driver = BrowserDriver.of(fakeClient().client);
    expect(screenOf(driver.localStorage())).toBeUndefined();
    expect(screenOf(driver.cookies())).toBeUndefined();
  });
});

describe('a page journal, declared by the pages outside systems', () => {
  it('is recognised, and a plain journal is not', () => {
    const { client } = fakeClient();

    expect(isPageJournal(BrowserDriver.of(client).journal('layout::toasts'))).toBe(true);
    expect(isPageJournal({ name: 'dom:layout::toasts', form: 'journal' })).toBe(false);
  });
});

describe('BrowserDriver — the elements a gesture would act on', () => {
  it('counts what the client finds on screen', async () => {
    const { client } = fakeClient();
    const driver = BrowserDriver.of({ ...client, countVisible: async () => 3 });

    expect(await driver.visibleMatches({ kind: 'role', role: 'button', name: 'Remove' })).toBe(3);
  });

  // A client of another engine may not count: the library then leaves the guard to its gesture.
  it('counts nothing when the client does not', async () => {
    const { client } = fakeClient();

    expect(await BrowserDriver.of(client).visibleMatches({ kind: 'role', role: 'button', name: 'Remove' })).toBeUndefined();
  });
});
