import { afterEach, describe, expect, it } from 'vitest';
import { Drivers, useDrivers } from '@semantic-cucumber/system/internal';
import { forgetDrivers } from '@semantic-cucumber/system/internal';

import type { Adapters } from '@semantic-cucumber/system/adapters';
import { UI, Kind, PageRole, usePages, registerDeclaredPages, forgetDeclaredPages } from '../../../src/runtime/front/pages';
import { CHECKBOX_SHOWN_SOURCE } from '../../../src/runtime/front/elements/checkbox';
import { attributesOf, isPage } from '../../../src/runtime/front/page/page-attributes';
import { declaredScopeRoots, declaredScopes, forgetDeclaredSelectors } from '../../../src/runtime/front/elements/declared-containers';

function fakeClient() {
  let emit: ((apparition: Adapters.DomApparition) => void) | null = null;
  let installed: readonly Adapters.DomProjection[] = [];
  let opened = 0;

  const client: Adapters.BrowserClient = {
    async open(journals, onApparition) {
      opened += 1;
      installed = journals;
      emit = onApparition;
    },
    async navigate() {},
    async currentUrl() {
      return '*';
    },
    async readLocalStorage() {
      return {};
    },
    async snapshot(projection) {
      return { subject: projection.subject, items: [{ id: 'sku-1' }], description: projection.description };
    },
    async isVisible() {
      return true;
    },
    async click() {},
    async fill() {},
    async select() {},
    async close() {},
  };

  const appear = (subject: string, items: unknown[]): void => emit?.({ subject, items });
  return { client, appear, installed: () => installed, opened: () => opened };
}

afterEach(() => {
  forgetDrivers();
  forgetDeclaredPages();
});

describe('UI.layout', () => {
  it('carries the route "*" and the description to the report', () => {
    const layout = UI.layout({
      description: 'Chrome applicatif',
      scope: UI.by.css('header'),
      elements: { toasts: { kind: Kind.TOASTER, select: '.toaster', data: (el: Element) => el } },
    });

    expect(attributesOf(layout).route).toBe('*');
    expect(attributesOf(layout).description).toBe('Chrome applicatif');
  });

  it('exposes a TOASTER selector as a journal resolved lazily on the driver, prefixed by the page', async () => {
    useDrivers({ browser: Drivers.browser(fakeClient().client) });
    const layout = UI.layout({
      description: 'Chrome',
      scope: UI.by.css('header'),
      elements: { toasts: { kind: Kind.TOASTER, select: '.toaster', data: (el: Element) => el } },
    });

    expect(layout.toasts.name).toBe('dom:layout::toasts');
  });
});

describe('UI.page', () => {
  it('carries its route and its description', () => {
    const page = UI.page({
      route: '/warehouses/:warehouseId',
      scope: UI.by.css('main'),
      access: 'public',
      description: 'Détail d’un entrepôt',
      elements: { toasts: { kind: Kind.TOASTER, select: '.toaster', data: (el: Element) => el } },
    });

    expect(attributesOf(page).route).toBe('/warehouses/:warehouseId');
    expect(attributesOf(page).description).toBe('Détail d’un entrepôt');
  });

  // The role is the access outcome.
  it('carries the CONTENT role by default', () => {
    const page = UI.page({
      route: '/tasks',
      scope: UI.by.css('main'),
      access: 'public',
      description: 'Le tableau',
      elements: {},
    });

    expect(attributesOf(page).role).toBe(PageRole.CONTENT);
  });

  it('keeps the declared role (the access outcome)', () => {
    const page = UI.page({
      route: '/forbidden',
      scope: UI.by.css('main'),
      role: PageRole.FORBIDDEN,
      description: "L'accès refusé",
      elements: {},
    });

    expect(attributesOf(page).role).toBe(PageRole.FORBIDDEN);
  });

  it('carries the access it declares: who may see it', () => {
    const page = UI.page({ route: '/albums', scope: UI.by.css('main'), access: 'authenticated', description: 'The albums', elements: {} });

    expect(attributesOf(page).access).toBe('authenticated');
  });

  // Declared, never deduced from a run: a page reached by an anonymous act may still show nothing of its content.
  it('refuses a content page that does not say who may see it', () => {
    expect(() => UI.page({ route: '/albums', scope: UI.by.css('main'), description: 'The albums', elements: {} } as never)).toThrow(
      `The page "The albums" (/albums) does not say who may see it: write access: 'public', 'authenticated' or 'restricted'.`,
    );
  });

  // The run compares it to the address of the browser, which always begins with one: written without, it is never on.
  it('refuses a route not written from its first /, naming the route to write', () => {
    expect(() => UI.page({ route: 'orders/:orderId', scope: UI.by.css('main'), access: 'authenticated', description: 'An order', elements: {} })).toThrow(
      `The route of the page "An order" (orders/:orderId) is not written from its first /. Write route: '/orders/:orderId'.`,
    );
    expect(() => UI.page({ route: 'http://localhost/orders', scope: UI.by.css('main'), access: 'public', description: 'The orders', elements: {} })).toThrow(
      `The route of the page "The orders" (http://localhost/orders) is not written from its first /. Write the path that follows the address of the application.`,
    );
  });

  // Two pages differing by their query would share every address of the screen: the report could not tell them apart.
  it('refuses a route that declares a query, naming its path and the query given when opening it', () => {
    expect(() => UI.page({ route: '/orders?tab=:tab', scope: UI.by.css('main'), access: 'public', description: 'The orders', elements: {} })).toThrow(
      `The route of the page "The orders" (/orders?tab=:tab) declares a query, but a page is known by its path. Write route: '/orders', and give the query when opening it, as in open(page, params, { query: { … } }).`,
    );
  });

  it('refuses an access it does not know', () => {
    expect(() => UI.page({ route: '/albums', scope: UI.by.css('main'), access: 'members' as never, description: 'The albums', elements: {} })).toThrow(
      `The page "The albums" (/albums) does not say who may see it: write access: 'public', 'authenticated' or 'restricted'.`,
    );
  });

  // A refusal lands on such a page: nobody asks for it for its content, so who may see it means nothing.
  it('refuses an access on a page a refusal lands on', () => {
    expect(() =>
      UI.page({ route: '/forbidden', scope: UI.by.css('main'), role: PageRole.FORBIDDEN, access: 'public', description: 'Access refused', elements: {} } as never),
    ).toThrow(`The page "Access refused" (/forbidden) is where a refusal lands: it takes no access, only its role.`);
  });

  // A DOM state (section, modal) is read as a snapshot after the When: the projection runs then in the page, and
  // the row-match asserts it like a journal.
  it('exposes a state selector as a snapshot resolved lazily on the driver', async () => {
    useDrivers({ browser: Drivers.browser(fakeClient().client) });
    const page = UI.page({
      route: '/warehouses/:warehouseId',
      scope: UI.by.css('main'),
      access: 'public',
      description: 'Détail',
      elements: { products: { kind: Kind.SECTION, select: '[data-sku]', data: (el: Element) => el } },
    });

    const products = page.products as unknown as { form: string; name: string; mark(): Promise<unknown>; since(m: unknown): Promise<unknown> };
    expect(products.form).toBe('state');
    expect(products.name).toBe('dom:/warehouses/:warehouseId::products');
    expect(await products.since(await products.mark())).toEqual([{ id: 'sku-1' }]);
  });
});

describe('registerDeclaredPages — scope by locator', () => {
  // A Locator as `select` crosses separately, as data: the scope travels in `locator`.
  it('serialises a journal Locator as selectKind `locator`, with an empty select', async () => {
    const spy = fakeClient();
    useDrivers({ browser: Drivers.browser(spy.client) });
    const layout = UI.layout({
      description: 'Chrome',
      scope: UI.by.css('header'),
      elements: { toasts: { kind: Kind.TOASTER, select: UI.by.testId('toast'), data: (el: Element) => el } },
    });

    usePages([layout]);
    await registerDeclaredPages();

    const posed = spy.installed()[0];
    expect(posed?.selectKind).toBe('locator');
    expect(posed?.select).toBe('');
    expect(posed?.locator).toEqual({ kind: 'testId', value: 'toast' });
  });
});

describe('the locators of a page', () => {
  it('exposes the declared locators on the page, as they are', () => {
    const openDetails = UI.by.testId('open-details');
    const page = UI.page({
      route: '/warehouses/:warehouseId',
      scope: UI.by.css('main'),
      access: 'public',
      description: 'Détail',
      elements: { products: { kind: Kind.SECTION, select: '[data-sku]', data: (el: Element) => el }, openDetails },
    });

    expect(page.openDetails).toBe(openDetails);
  });
});

describe('registerDeclaredPages', () => {
  // The page the browser opens on is captured at its opening: told nothing yet, its elements would stand in no scope.
  it('tells the capture the selectors the pages declare before the browser opens', async () => {
    forgetDeclaredSelectors();
    const notes: string[] = [];
    const spy = fakeClient();
    const capture = {
      noteContainers: (selectors: readonly string[]) => notes.push(`containers ${selectors.join(' ')}`),
      noteTargets: (selectors: readonly string[]) => notes.push(`targets ${selectors.join(' ')}`),
      noteScopes: (selectors: readonly string[]) => notes.push(`scopes ${selectors.join(' ')}`),
    } as unknown as Adapters.ReplayCapture;
    const client: Adapters.BrowserClient = {
      ...spy.client,
      replay: capture,
      async open(journals, onApparition) {
        notes.push('open');
        await spy.client.open(journals, onApparition);
      },
    };
    useDrivers({ browser: Drivers.browser(client) });
    usePages([
      UI.page({ route: '/cart', scope: UI.by.css('main'), access: 'public', description: 'The cart', elements: { help: UI.components.link(UI.by.css('a.help')) } }),
      UI.layout({ description: 'Chrome', scope: [UI.by.css('header')], elements: { toasts: { kind: Kind.TOASTER, select: '.toaster', data: (element: Element) => element } } }),
    ]);
    await registerDeclaredPages();

    expect(notes).toEqual(['containers ', 'targets a.help', 'scopes main header', 'open']);
  });

  it('installs on the driver only the declared journal selectors', async () => {
    const spy = fakeClient();
    const driver = Drivers.browser(spy.client);
    useDrivers({ browser: driver });
    const layout = UI.layout({
      description: 'Chrome',
      scope: UI.by.css('header'),
      elements: {
        toasts: { kind: Kind.TOASTER, select: '.toaster', data: (el: Element) => el },
        modal: { kind: Kind.DIALOG, select: '.modal', data: (el: Element) => el },
      },
    });

    usePages([layout]);
    await registerDeclaredPages();

    expect(spy.installed().map((projection) => projection.subject)).toEqual(['layout::toasts']);
  });

  // The CSS scope crosses as is, resolved by the locator on the client side.
  it('installs the CSS scope, the serialised data and the key as the default caption', async () => {
    const spy = fakeClient();
    const driver = Drivers.browser(spy.client);
    useDrivers({ browser: driver });
    const layout = UI.layout({
      description: 'Chrome',
      scope: UI.by.css('header'),
      elements: { toasts: { kind: Kind.TOASTER, select: '.toaster', data: (element: Element) => element } },
    });

    usePages([layout]);
    await registerDeclaredPages();

    const posed = spy.installed()[0];
    expect(posed?.select).toBe('.toaster');
    expect(posed?.selectKind).toBe('css');
    expect(posed?.data).toContain('element');
    expect(posed?.description).toBe('toasts');
  });

  it('does nothing without a listed page or a browser', async () => {
    await expect(registerDeclaredPages()).resolves.toBeUndefined();
  });

  // A suite init just hooked up has no page yet, and its scenarios already navigate.
  it('opens the browser of a front infra even without a listed page', async () => {
    const spy = fakeClient();
    useDrivers({ browser: Drivers.browser(spy.client) });

    await registerDeclaredPages();

    expect(spy.opened()).toBe(1);
  });

  it('opens the driver browser as soon as pages are listed', async () => {
    const spy = fakeClient();
    const driver = Drivers.browser(spy.client);
    useDrivers({ browser: driver });
    const layout = UI.layout({
      description: 'Chrome',
      scope: UI.by.css('header'),
      elements: { toasts: { kind: Kind.TOASTER, select: '.toaster', data: (el: Element) => el } },
    });

    usePages([layout]);
    await registerDeclaredPages();
    // Opened with the journal selector, without going through watchAll.
    expect(spy.installed()).toHaveLength(1);
  });

  it('throws, naming the system, when pages are listed without a driver', async () => {
    const layout = UI.layout({
      description: 'Chrome',
      scope: UI.by.css('header'),
      elements: { toasts: { kind: Kind.TOASTER, select: '.toaster', data: (el: Element) => el } },
    });

    usePages([layout]);

    await expect(registerDeclaredPages()).rejects.toThrowError(/a browser \(the pages observe the DOM\)/);
  });
});

describe('the scope of a page', () => {
  it('is kept on the page, as declared', () => {
    const page = UI.page({ route: '/cart', scope: UI.by.css('main'), access: 'public', description: 'The cart', elements: {} });

    expect(attributesOf(page).scope).toEqual({ kind: 'css', value: 'main' });
  });

  it('is kept on the layout as the list of its roots', () => {
    const layout = UI.layout({ description: 'The storefront chrome', scope: [UI.by.css('header'), UI.by.testId('toaster')], elements: {} });

    expect(attributesOf(layout).scope).toEqual([
      { kind: 'css', value: 'header' },
      { kind: 'testId', value: 'toaster' },
    ]);
  });

  it('is the whole screen when said so', () => {
    const page = UI.page({ route: '/login', scope: UI.wholeScreen, access: 'public', description: 'Signing in', elements: {} });

    expect(UI.wholeScreen).toBeDefined();
    expect(attributesOf(page).scope).toBe(UI.wholeScreen);
  });

  // A project in JavaScript, or a cast, escapes the types: the declaration still refuses it, as soon as it is loaded.
  it('refuses a page without one, saying what to write', () => {
    const declare = (): unknown =>
      UI.page({ route: '/cart', access: 'public', description: 'The cart', elements: {} } as unknown as Parameters<typeof UI.page>[0]);

    expect(declare).toThrow(
      `The page "The cart" (/cart) declares no scope. Write scope: UI.by.css('…') with the element the page is shown in, or scope: UI.wholeScreen when it takes the whole screen.`,
    );
  });

  it('refuses a layout without one', () => {
    const declare = (): unknown => UI.layout({ description: 'The storefront chrome', elements: {} } as unknown as Parameters<typeof UI.layout>[0]);

    expect(declare).toThrow(`The layout "The storefront chrome" declares no scope.`);
  });

  it('refuses a scope found by a role', () => {
    const declare = (): unknown =>
      UI.page({ route: '/cart', scope: UI.by.role('main') as never, access: 'public', description: 'The cart', elements: {} });

    expect(declare).toThrow(
      `The scope of the page "The cart" (/cart) is found by role. A scope is found by CSS or by a test id, with UI.by.css('…') or UI.by.testId('…').`,
    );
  });

  it('refuses a scope narrowed by another element', () => {
    const declare = (): unknown =>
      UI.page({ route: '/cart', scope: { ...UI.by.css('main'), within: UI.by.css('#app') } as never, access: 'public', description: 'The cart', elements: {} });

    expect(declare).toThrow(`The scope of the page "The cart" (/cart) is narrowed by within or has. Write the element the page is shown in as one CSS selector.`);
  });

  it('refuses a scope whose CSS only a test engine understands', () => {
    const declare = (): unknown => UI.page({ route: '/cart', scope: UI.by.css('main >> .cart'), access: 'public', description: 'The cart', elements: {} });

    expect(declare).toThrow(`The scope of the page "The cart" (/cart) uses >>, which the browser does not understand. Write a CSS selector.`);
  });

  it('refuses an empty list', () => {
    const declare = (): unknown => UI.layout({ description: 'The storefront chrome', scope: [] as never, elements: {} });

    expect(declare).toThrow(`The scope of the layout "The storefront chrome" is an empty list. Write the elements the layout is shown in.`);
  });

  it('refuses a scope that is no locator, written so in JavaScript', () => {
    const declare = (): unknown => UI.page({ route: '/cart', scope: 'main' as never, access: 'public', description: 'The cart', elements: {} });

    expect(declare).toThrow(`The scope of the page "The cart" (/cart) is no locator. Write UI.by.css('…') or UI.by.testId('…') with the element the page is shown in.`);
  });

  it('refuses a blank selector, which finds nothing', () => {
    const declare = (): unknown => UI.page({ route: '/cart', scope: UI.by.css(' '), access: 'public', description: 'The cart', elements: {} });

    expect(declare).toThrow(`The scope of the page "The cart" (/cart) is a blank selector. Write the element the page is shown in.`);
  });

  describe('of the pages listed in initSemantics', () => {
    const chrome = () => UI.layout({ description: 'The chrome', scope: [UI.by.css('header'), UI.by.testId('toaster')], elements: {} });

    it('is kept for the capture, each root once, the whole screen holding none', () => {
      const cart = UI.page({ route: '/cart', scope: UI.by.css('main'), access: 'public', description: 'The cart', elements: {} });
      const orders = UI.page({ route: '/orders', scope: UI.by.css('main'), access: 'public', description: 'The orders', elements: {} });
      const login = UI.page({ route: '/login', scope: UI.wholeScreen, access: 'public', description: 'Signing in', elements: {} });
      usePages([cart, orders, login, chrome()]);

      expect(declaredScopes()).toEqual([
        { route: '/cart', roots: ['main'] },
        { route: '/orders', roots: ['main'] },
        { route: '/login', wholeScreen: true },
        { route: '*', roots: ['header', '[data-testid="toaster"]'] },
      ]);
      expect(declaredScopeRoots()).toEqual(['main', 'header', '[data-testid="toaster"]']);
    });

    it('refuses a page shown in a root of the layout, naming both and the root', () => {
      const board = UI.page({ route: '/board', scope: [UI.by.css('header'), UI.by.css('main')], access: 'public', description: 'The board', elements: {} });
      const toasts = UI.page({ route: '/toasts', scope: UI.by.css('[data-testid="toaster"]'), access: 'public', description: 'The toasts', elements: {} });

      expect(() => usePages([board, chrome()])).toThrow(
        'The page "The board" (/board) and the layout "The chrome" are both shown in header. Give the page the element only it is shown in.',
      );
      const login = UI.page({ route: '/login', scope: UI.wholeScreen, access: 'public', description: 'Signing in', elements: {} });
      const wholeChrome = UI.layout({ description: 'The whole chrome', scope: UI.wholeScreen, elements: {} });
      expect(() => usePages([login, wholeChrome])).toThrow(
        'The page "Signing in" (/login) and the layout "The whole chrome" are both shown on the whole screen. Give one of them the element only it is shown in.',
      );
      expect(() => usePages([chrome(), toasts])).toThrow(
        'The page "The toasts" (/toasts) and the layout "The chrome" are both shown in [data-testid="toaster"]. Give the page the element only it is shown in.',
      );
    });
  });
});

describe('the names a page leaves to the user', () => {
  it('gives every name to the elements and locators it declares, the page keeping its own route, description, scope, role and access', () => {
    useDrivers({ browser: Drivers.browser(fakeClient().client) });
    const search = UI.by.label('Search');
    const page = UI.page({
      route: '/products/:sku',
      scope: UI.by.css('main'),
      access: 'public',
      description: 'A product',
      elements: {
        description: UI.components.element(UI.by.testId('description')),
        route: UI.components.element(UI.by.testId('route')),
        scope: UI.components.element(UI.by.testId('scope')),
        role: UI.components.element(UI.by.testId('role')),
        access: UI.components.element(UI.by.testId('access')),
        locators: search,
      },
    });

    expect(attributesOf(page)).toEqual({ route: '/products/:sku', description: 'A product', scope: { kind: 'css', value: 'main' }, role: PageRole.CONTENT, access: 'public' });
    expect(['description', 'route', 'scope', 'role', 'access'].map((key) => (page[key as 'description'] as unknown as { name: string }).name)).toEqual([
      'dom:/products/:sku::description',
      'dom:/products/:sku::route',
      'dom:/products/:sku::scope',
      'dom:/products/:sku::role',
      'dom:/products/:sku::access',
    ]);
    expect(page.locators).toBe(search);
    expect(isPage(page)).toBe(true);
  });

  it('tells a page from an object that only has a route', () => {
    expect(isPage({ route: '/cart', description: 'The cart' })).toBe(false);
  });

  it('exposes a bare locator on a layout as it is', () => {
    const menu = UI.by.css('.menu');
    expect(UI.layout({ description: 'The chrome', scope: UI.by.css('header'), elements: { menu } }).menu).toBe(menu);
  });
});

describe('which of the elements it finds a page element reads', () => {
  async function projectionsRead(): Promise<Record<string, Adapters.DomProjection>> {
    const read: Record<string, Adapters.DomProjection> = {};
    const client: Adapters.BrowserClient = {
      ...fakeClient().client,
      async snapshot(projection) {
        read[projection.subject.split('::')[1] ?? ''] = projection;
        return { subject: projection.subject, items: [] };
      },
    };
    useDrivers({ browser: Drivers.browser(client) });
    const page = UI.page({
      route: '/account',
      scope: UI.by.css('main'),
      access: 'public',
      description: 'Account',
      elements: {
        save: UI.components.button('Save'),
        newsletter: UI.components.checkbox('Newsletter'),
        giftWrap: UI.components.checkbox('Gift wrapping', { toggleWith: UI.by.css('#gift-wrap-track') }),
      },
    });
    for (const element of [page.save, page.newsletter, page.giftWrap]) await (element as unknown as { since(mark: null): Promise<unknown> }).since(null);
    return read;
  }

  const tellsShown = (projection: Adapters.DomProjection | undefined) => new Function(`return (${projection?.shownWhen})`)() as (element: unknown) => boolean;

  it('leaves to the client which buttons are on screen', async () => {
    expect((await projectionsRead())['save']?.shownWhen).toBeUndefined();
  });

  it('tells a box shown by the rule of a box, which a browser plays', async () => {
    expect((await projectionsRead())['newsletter']?.shownWhen).toBe(CHECKBOX_SHOWN_SOURCE);
  });

  // The page draws such a box with an element the box does not know: nothing of the box says whether the drawing shows.
  it('reads a box that declares what the user clicks, whatever the page displays of it', async () => {
    expect(tellsShown((await projectionsRead())['giftWrap'])({})).toBe(true);
  });
});

