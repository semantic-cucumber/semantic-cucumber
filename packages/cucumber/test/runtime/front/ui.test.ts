import { afterEach, describe, expect, it } from 'vitest';
import { within } from '@semantic-cucumber/system';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { Drivers, useDrivers } from '@semantic-cucumber/system/internal';
import { forgetDrivers } from '@semantic-cucumber/system/internal';
import { UI, Browser, PageRole } from '../../../src/runtime/front/pages';
import { attachRouteReading, routePlaceholderOf, type ThenUi } from '../../../src/runtime/front/ui';

/** In memory, enough to check what the route, the storage and the cookies return. */
function fakeClient(
  url = 'http://localhost:4201/',
  storage: Record<string, string> = {},
  cookies: Record<string, string> = {},
) {
  let current = url;
  const client: Adapters.BrowserClient = {
    async open() {},
    async navigate(to) {
      current = to;
    },
    async currentUrl() {
      return current;
    },
    async readLocalStorage() {
      return storage;
    },
    async readCookies() {
      return cookies;
    },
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
  return { client, urlNow: () => current };
}

/** Captures what `Then.UI.RouteIs` hands to `Then.Fact(…).holdsIn`: the phrase, then the check's arguments. */
function captor() {
  const calls: unknown[][] = [];
  const Then = {
    Fact: (pattern: string) => ({
      holdsIn: (...args: unknown[]) => {
        calls.push([pattern, ...args]);
        return { forLegacyScenarios: () => undefined };
      },
    }),
  };
  attachRouteReading(Then);
  return { Then: Then as unknown as { UI: ThenUi }, calls };
}

afterEach(() => forgetDrivers());

describe('Browser.route (observable provided by the library)', () => {
  it('reads the current route and returns it on one { route } row, origin stripped', async () => {
    const spy = fakeClient('http://localhost:4201/warehouse/wh-1?sku=sku-1');
    useDrivers({ browser: Drivers.browser(spy.client) });

    const rows = await Browser.route.since(await Browser.route.mark());

    expect(rows).toEqual([{ route: '/warehouse/wh-1?sku=sku-1' }]);
  });

  it('names its observable dom:route, to be filed in the ui family of the report', () => {
    useDrivers({ browser: Drivers.browser(fakeClient().client) });
    expect(Browser.route.name).toBe('dom:route');
  });
});

describe('Browser.sessionStorage (observable provided by the library)', () => {
  it('reads the sessionStorage and returns one { key, value } row per entry', async () => {
    useDrivers({ browser: Drivers.browser({ ...fakeClient().client, readSessionStorage: async () => ({ 'checkout.step': 'address' }) }) });

    const rows = await Browser.sessionStorage.since(await Browser.sessionStorage.mark());

    expect(rows).toEqual([{ key: 'checkout.step', value: 'address' }]);
  });
});

describe('Browser.localStorage (observable provided by the library)', () => {
  it('reads the localStorage and returns one { key, value } row per entry', async () => {
    const spy = fakeClient('http://localhost:4201/', { 'pref.theme': 'dark', 'pref.density': 'compact' });
    useDrivers({ browser: Drivers.browser(spy.client) });

    const rows = await Browser.localStorage.since(await Browser.localStorage.mark());

    expect(rows).toEqual([
      { key: 'pref.theme', value: 'dark' },
      { key: 'pref.density', value: 'compact' },
    ]);
  });

  it('names its observable dom:storage, to be filed in the ui family of the report', () => {
    useDrivers({ browser: Drivers.browser(fakeClient().client) });
    expect(Browser.localStorage.name).toBe('dom:storage');
  });

  it('returns an empty collection when nothing is persisted', async () => {
    useDrivers({ browser: Drivers.browser(fakeClient().client) });

    const rows = await Browser.localStorage.since(await Browser.localStorage.mark());

    expect(rows).toEqual([]);
  });
});

describe('Browser.cookies (observable provided by the library)', () => {
  it('reads the cookies and returns one { name, value } row per cookie', async () => {
    const spy = fakeClient('http://localhost:4201/', {}, { auth: 'alice', theme: 'dark' });
    useDrivers({ browser: Drivers.browser(spy.client) });

    const rows = await Browser.cookies.since(await Browser.cookies.mark());

    expect(rows).toEqual([
      { name: 'auth', value: 'alice' },
      { name: 'theme', value: 'dark' },
    ]);
  });

  it('names its observable dom:cookies, to be filed in the ui family of the report', () => {
    useDrivers({ browser: Drivers.browser(fakeClient().client) });
    expect(Browser.cookies.name).toBe('dom:cookies');
  });
});

describe('Then.UI.RouteIs (facade over Browser.route)', () => {
  it('registers a Then.Fact read on Browser.route through .holdsIn', () => {
    useDrivers({ browser: Drivers.browser(fakeClient().client) });
    const { Then, calls } = captor();

    Then.UI.RouteIs('the user is redirected to {string}');

    expect(calls).toHaveLength(1);
    const [pattern, system] = calls[0]!;
    expect(pattern).toBe('the user is redirected to {string}');
    expect((system as { name: string }).name).toBe('dom:route');
  });

  it('passes the within budget when given', () => {
    useDrivers({ browser: Drivers.browser(fakeClient().client) });
    const { Then, calls } = captor();

    Then.UI.RouteIs('the user is redirected to {string}', within('5s'));

    // (pattern, system, budget, matcher): the budget third, before the matcher.
    expect(calls[0]).toHaveLength(4);
    expect(calls[0]![2]).toEqual(within('5s'));
  });

  it('the matcher compares the observed route with the captured expectation', () => {
    useDrivers({ browser: Drivers.browser(fakeClient().client) });
    const { Then, calls } = captor();

    Then.UI.RouteIs<object>('the {member} is redirected to {string}');
    const matcher = calls[0]!.find((arg) => typeof arg === 'function') as (rows: unknown, named: Record<string, unknown>) => void;

    expect(() => matcher([{ route: '/warehouse/wh-1' }], { member: {}, string: '/warehouse/wh-1' })).not.toThrow();
    expect(() => matcher([{ route: '/warehouse/wh-1' }], { member: {}, string: '/other' })).toThrow();
  });

  it('reads the expectation from the route placeholder, else from the only text placeholder', () => {
    expect(routePlaceholderOf('lands on {path:word} from {route:string}')).toBe('route');
    expect(routePlaceholderOf('the {member} lands on {path:word}')).toBe('path');
    expect(() => routePlaceholderOf('lands on {a:word} or {b:word}')).toThrow(/Write it: 'the \{customer\} lands on \{route:string\}'/);
  });
});

describe('Then.UI.RouteIs with a typed page', () => {
  const ForbiddenPage = UI.page({
    route: '/forbidden',
    scope: UI.by.css('main'),
    role: PageRole.FORBIDDEN,
    description: "L'accès refusé",
    elements: {},
  });

  it('takes the expected route from the page, not from a captured {string}', () => {
    useDrivers({ browser: Drivers.browser(fakeClient().client) });
    const { Then, calls } = captor();

    Then.UI.RouteIs('the member is denied access', ForbiddenPage);

    const [pattern, system, matcher] = calls[0]!;
    expect(pattern).toBe('the member is denied access');
    expect((system as { name: string }).name).toBe('dom:route');
    // The matcher takes only the rows: the expectation is page.route, not a runtime argument.
    expect(() => (matcher as (rows: unknown) => void)([{ route: '/forbidden' }])).not.toThrow();
    expect(() => (matcher as (rows: unknown) => void)([{ route: '/tasks' }])).toThrow();
  });

  it('passes the within budget third, before the matcher', () => {
    useDrivers({ browser: Drivers.browser(fakeClient().client) });
    const { Then, calls } = captor();

    Then.UI.RouteIs('the member is denied access', ForbiddenPage, within('5s'));

    expect(calls[0]).toHaveLength(4);
    expect(calls[0]![2]).toEqual(within('5s'));
  });
});

describe('Then.UI.RouteIs reads the page route as a pattern', () => {
  function pageMatcher(route: string): (rows: unknown) => void {
    useDrivers({ browser: Drivers.browser(fakeClient().client) });
    const { Then, calls } = captor();
    Then.UI.RouteIs('the customer is on the page', UI.page({ route, scope: UI.by.css('main'), access: 'public', description: 'A page', elements: {} }));
    return calls[0]![2] as (rows: unknown) => void;
  }

  it('a :parameter segment stands for any one segment of the observed route', () => {
    expect(() => pageMatcher('/products/:sku')([{ route: '/products/mug-blue' }])).not.toThrow();
  });

  it('a :parameter segment is not empty and spans a single segment', () => {
    expect(() => pageMatcher('/products/:sku')([{ route: '/products' }])).toThrow();
    expect(() => pageMatcher('/products/:sku')([{ route: '/products/' }])).toThrow();
    expect(() => pageMatcher('/products/:sku')([{ route: '/products/a/b' }])).toThrow();
  });

  it('the literal segments must be equal', () => {
    expect(() => pageMatcher('/orders/:orderId')([{ route: '/products/o-1' }])).toThrow();
  });

  it('a query the page does not declare does not prevent the match', () => {
    expect(() => pageMatcher('/unauthorized')([{ route: '/unauthorized?returnUrl=%2Fadmin' }])).not.toThrow();
    expect(() => pageMatcher('/products/:sku')([{ route: '/products/mug-blue?tab=reviews' }])).not.toThrow();
  });

  it('the failure names the page route and the observed one', () => {
    expect(() => pageMatcher('/products/:sku')([{ route: '/products' }])).toThrow(/\/products\/:sku[\s\S]*"\/products"/);
  });
});

describe('Then.UI.RouteIs returns the chain of the phrase it registers', () => {
  it('offers .forLegacyScenarios like every other phrase', () => {
    useDrivers({ browser: Drivers.browser(fakeClient().client) });
    const legacy = { forLegacyScenarios: () => undefined };
    const Then = { Fact: () => ({ holdsIn: () => legacy }) };
    attachRouteReading(Then);

    const ui = (Then as unknown as { UI: ThenUi }).UI;

    expect(ui.RouteIs('the customer lands on {string}')).toBe(legacy);
    expect(ui.RouteIs('the customer lands on {string}', within('5s'))).toBe(legacy);
  });
});
