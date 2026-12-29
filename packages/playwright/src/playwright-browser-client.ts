import { type Browser, type BrowserContext, type Locator, type Page, type WebSocketRoute, chromium } from '@playwright/test';
import { BrowserReplay, type PageScripting } from '@semantic-cucumber/replay';
import type { PlaywrightBrowserClientConfig } from '@semantic-cucumber/system';
import type { Adapters } from '@semantic-cucumber/system/adapters';

import { MainFrameNavigations } from './main-frame-navigations';
import { applicationOrigins, PageCalls } from './page-calls';
import { readIndexedDbRecords, seedIndexedDbRecords } from './indexed-db';
import { forgetOriginStorage, readWebStorage, removeWebStorageKeys, seedWebStorage } from './web-storage';
import { BrowserUnderConditions } from './browser-under-conditions';
import { localeAtLaunch } from './browser-locale';
import { observeJournalsInPage } from './journal-observer';
import { withTimeout } from './with-timeout';
import { playwrightCookieOf, sessionCookieOf } from './session-cookies';
import { routeApplicationCalls } from './application-calls-route';
import { fillConcealingPasswords } from './concealed-fill';
import { onScreen, resolvedLocator } from './locator-resolution';

const SETTLE_QUIET_MS = 100;
// A page that keeps calling (polling, a live channel) is never idle: past this, its screen is measured as it stands.
const SETTLE_TIMEOUT_MS = 3000;

const BLANK_PAGE_PATH = '/__semantic-cucumber/blank';
const BLANK_PAGE_PATH_GLOB = `**${BLANK_PAGE_PATH}`;
const BLANK_PAGE = '<!doctype html><title>semantic-cucumber</title>';
// Playwright's own default for actions, set explicitly so that the steps' timeout follows it.
const GESTURE_TIMEOUT = 30_000;

// Playwright takes the first option whose value or label matches: the port asks for the value first, then the label.
// Told as a value or a label, never as an index: a list filled again before the gesture would shift it.
async function optionCriteria(select: Locator, asked: readonly string[]): Promise<({ value: string } | { label: string })[] | undefined> {
  const criteria = await select.evaluate((element, wanted) => {
    const list = element instanceof HTMLLabelElement ? element.control : element;
    if (!(list instanceof HTMLSelectElement)) return [];
    const options = Array.from(list.options);
    return wanted.map((text) => {
      if (options.some((option) => option.value === text)) return { value: text };
      const labelled = options.find((option) => option.label.replace(/\s+/g, ' ').trim() === text);
      return labelled === undefined ? null : { label: labelled.label };
    });
  }, asked);
  const known = criteria.filter((criterion) => criterion !== null);
  return known.length === asked.length ? known : undefined;
}

/**
 * The reference client: the mechanics live here, what is semantic (pages, projections, app-specific
 * preconditions) stays in the corpus, set by subclassing. Framework-agnostic. `page`/`context` are
 * `protected` so a subclass can add its own gestures (pushing an event, waiting for a subscription).
 */
export class PlaywrightBrowserClient implements Adapters.BrowserClient, Adapters.BrowserNetwork {
  readonly gestureTimeout = GESTURE_TIMEOUT;
  readonly filtersByContent = true;
  protected browser?: Browser;
  protected context?: BrowserContext;
  protected page!: Page;
  private journals: readonly Adapters.DomProjection[] = [];
  // Requested before the browser opens, armed on the page in `open`.
  private readonly pendingWebSocketRoutes: { readonly urlGlob: string; readonly onOpen: (ws: WebSocketRoute) => void }[] = [];
  protected readonly baseUrl: string;
  private readonly headless: boolean;
  private readonly locale?: string;
  private readonly timezoneId?: string;
  private readonly browserReplay?: BrowserReplay<Locator>;
  private readonly navigations = new MainFrameNavigations();
  private calls = new PageCalls();
  private conditions?: BrowserUnderConditions;
  private mockBaseUrls: readonly string[] | undefined;

  /** Where the application's mocks are served: their calls make the page wait, as its own do, and a service of others no longer does. */
  awaitCallsTo(mockBaseUrls: readonly string[]): void {
    this.mockBaseUrls = mockBaseUrls;
  }

  constructor(config: PlaywrightBrowserClientConfig = {}) {
    this.baseUrl = config.baseUrl ?? 'http://localhost:4300';
    this.headless = config.headless ?? true;
    this.locale = config.locale;
    this.timezoneId = config.timezoneId;
    if (config.replay === true) this.browserReplay = new BrowserReplay(this.pageScripting());
  }

  get replay(): Adapters.BrowserClient['replay'] {
    return this.browserReplay;
  }

  async open(journals: readonly Adapters.DomProjection[], onApparition: (a: Adapters.DomApparition) => void): Promise<void> {
    this.journals = journals;
    this.browser = await chromium.launch({ headless: this.headless, ...localeAtLaunch(this.locale, this.timezoneId) });
    this.context = await this.browser.newContext({ baseURL: this.baseUrl });

    // tsx/esbuild wraps every function given to page.evaluate in a `__name` helper (keepNames) the page lacks. A string
    // literal, so that esbuild leaves the shim itself alone.
    await this.context.addInitScript('globalThis.__name = globalThis.__name || function (f) { return f };');

    // Before the first page: a subclass's init scripts must run before the app's.
    await this.prepareContext(this.context);

    this.page = await this.context.newPage();
    this.page.setDefaultTimeout(this.gestureTimeout);
    this.navigations.follow(this.page);
    this.calls = new PageCalls({ applicationOrigins: () => applicationOrigins(this.baseUrl, this.mockBaseUrls) });
    this.calls.follow(this.page);
    this.conditions = new BrowserUnderConditions(this.context, this.page, this.baseUrl, this.locale);
    await this.conditions.locale.apply({});
    await this.page.route(BLANK_PAGE_PATH_GLOB, (route) => route.fulfill({ contentType: 'text/html', body: BLANK_PAGE }));
    this.collectReplayAssets(this.page);

    // The in-page observer cannot take screenshots: it sends the element's index, and the capture is taken here, in Node.
    await this.page.exposeFunction(
      '__semanticApparition__',
      async (raw: { subject: string; item: unknown; index: number; description?: string }) => {
        const journal = this.journals.find((candidate) => candidate.subject === raw.subject);
        const capture = journal ? await this.captureFor(journal, raw.index) : undefined;
        onApparition({ subject: raw.subject, items: [raw.item], capture, description: raw.description });
      },
    );

    await this.observeJournalsOnEveryDocument();

    // Before any navigation: otherwise the app's socket would reach for a server that does not exist.
    for (const route of this.pendingWebSocketRoutes) {
      await this.page.routeWebSocket(route.urlGlob, (ws) => route.onOpen(ws));
    }

    await this.page.goto('/', { waitUntil: 'domcontentloaded' });

    // A subclass waits here for the app to settle (framework boot, auth-guard redirect): reading a document that a
    // redirect replaces right after would leave the journal empty.
    await this.afterInitialLoad(this.page);
    await this.browserReplay?.captureStartingPage();
  }

  // Extension points of `open`, overridden by a subclass instead of rewriting it.
  protected async prepareContext(_context: BrowserContext): Promise<void> {}
  protected async afterInitialLoad(_page: Page): Promise<void> {}

  useLocale(locale: Adapters.Locale): Promise<void> {
    return this.onSettledPage(() => this.conditions!.locale.apply(locale));
  }

  async navigate(url: string): Promise<void> {
    // Resolved as the browser context resolves it: against the base of the application, not the page shown.
    await this.browserReplay?.beforeGesture({ verb: 'navigate', value: new URL(url, this.baseUrl).href });
    await this.conditions!.navigating(async () => void (await this.page.goto(url, { waitUntil: 'domcontentloaded' })));
  }

  async settled(): Promise<void> {
    await this.calls.settled(SETTLE_QUIET_MS, SETTLE_TIMEOUT_MS);
  }

  applyConditions(conditions: Adapters.BrowserConditions): Promise<void> {
    return this.conditions!.apply(conditions);
  }

  async currentUrl(): Promise<string> {
    return this.page.url();
  }

  readLocalStorage(): Promise<Record<string, string>> {
    return readWebStorage(this.page, 'localStorage');
  }

  async readCookies(): Promise<Record<string, string>> {
    const cookies = await this.context!.cookies();
    return Object.fromEntries(cookies.map((cookie) => [cookie.name, cookie.value]));
  }

  // Storage belongs to the origin already open, so the write survives the next same-origin navigation.
  async seedCookie(name: string, value: string): Promise<void> {
    await this.context!.addCookies([{ name, value, url: this.baseUrl }]);
  }

  seedLocalStorage(entries: Record<string, string>): Promise<void> {
    return seedWebStorage(this.page, 'localStorage', entries);
  }

  readSessionStorage(): Promise<Record<string, string>> {
    return readWebStorage(this.page, 'sessionStorage');
  }

  seedSessionStorage(entries: Record<string, string>): Promise<void> {
    return seedWebStorage(this.page, 'sessionStorage', entries);
  }

  readIndexedDb(database: string, store: string): Promise<readonly unknown[]> {
    return readIndexedDbRecords(this.page, database, store);
  }

  seedIndexedDb(database: Adapters.IndexedDbShape, store: string, records: readonly unknown[]): Promise<void> {
    return seedIndexedDbRecords(this.page, database, store, records);
  }

  // An actor's session. `context.cookies()` sees the httpOnly ones that `document.cookie` hides.
  async readSession(): Promise<Adapters.SessionState> {
    return this.onSettledPage(async () => {
      const cookies = await this.context!.cookies();
      return {
        cookies: Object.fromEntries(cookies.map((cookie) => [cookie.name, sessionCookieOf(cookie)])),
        localStorage: await this.readLocalStorage(),
        sessionStorage: await this.readSessionStorage(),
      };
    });
  }

  async applySession(session: Adapters.SessionState): Promise<void> {
    await this.onSettledPage(() => this.writeSession(session));
  }

  private async writeSession(session: Adapters.SessionState): Promise<void> {
    const cookies = Object.entries(session.cookies).map(([name, cookie]) => playwrightCookieOf(name, cookie, this.baseUrl));
    if (cookies.length > 0) await this.context!.addCookies(cookies);
    if (Object.keys(session.localStorage).length > 0) await this.seedLocalStorage({ ...session.localStorage });
    const tabEntries = session.sessionStorage ?? {};
    if (Object.keys(tabEntries).length > 0) await this.seedSessionStorage({ ...tabEntries });
  }

  async removeSession(session: Adapters.SessionState): Promise<void> {
    await this.onSettledPage(() => this.eraseSession(session));
  }

  // Only these keys: a global `clearCookies()` would take away a preference set alongside.
  private async eraseSession(session: Adapters.SessionState): Promise<void> {
    for (const name of Object.keys(session.cookies)) await this.context!.clearCookies({ name });
    await removeWebStorageKeys(this.page, { localStorage: Object.keys(session.localStorage), sessionStorage: Object.keys(session.sessionStorage ?? {}) });
  }

  // The same page serves every scenario: sessionStorage and IndexedDB would otherwise carry the last login.
  async reset(): Promise<void> {
    await this.conditions!.restore();
    await this.leaveTheApp();
    await this.context!.clearCookies();
    await forgetOriginStorage(this.page);
  }

  // A sign-in stores its token, then bounces through its identity provider: what is read or written meanwhile belongs to
  // a page about to go away, and the gesture after it would be interrupted by the next hop.
  private async onSettledPage<T>(touch: () => Promise<T>): Promise<T> {
    const deadline = Date.now() + this.gestureTimeout;
    for (;;) {
      await this.waitUntilSettled();
      try {
        return await touch();
      } catch (error) {
        if (!isPageGone(error) || Date.now() > deadline) throw error;
      }
    }
  }

  private async waitUntilSettled(): Promise<void> {
    await this.navigations.untilNoneInFlight();
    await this.page.waitForLoadState('domcontentloaded');
  }

  // The app of the scenario before may still be working (a checkout waiting for its last order): left running, it
  // would write over what the next scenario seeds. A blank page of the same origin stops it and keeps the
  // origin's storage within reach, without asking the app's server for anything.
  private async leaveTheApp(): Promise<void> {
    await this.page.goto(BLANK_PAGE_PATH, { waitUntil: 'domcontentloaded' });
  }

  async route(handle: (request: Adapters.InterceptedRequest) => Adapters.InterceptedResponse | null): Promise<void> {
    await routeApplicationCalls(this.page, handle);
  }

  // Never `connectToServer`: the socket is fully mocked. `send` waits for the app to open it, so a push sent before the
  // app subscribed is not lost. The current socket, not the first: a `goto` reloads the document and reopens one, and
  // pushing on the closed one would be silent.
  routeWebSocket(urlGlob: string): Adapters.WebSocketRouteHandle {
    let current: WebSocketRoute | undefined;
    let waiters: ((ws: WebSocketRoute) => void)[] = [];
    const listeners: ((frame: string) => void)[] = [];
    this.pendingWebSocketRoutes.push({
      urlGlob,
      onOpen: (ws) => {
        current = ws;
        ws.onClose(() => {
          if (current === ws) current = undefined;
        });
        ws.onMessage((frame) => {
          const text = typeof frame === 'string' ? frame : frame.toString();
          for (const listener of listeners) listener(text);
        });
        const woken = waiters;
        waiters = [];
        for (const wake of woken) wake(ws);
      },
    });
    return {
      send: async (message: string) => {
        const ws =
          current ??
          (await withTimeout(
            new Promise<WebSocketRoute>((resolve) => waiters.push(resolve)),
            5000,
            `WebSocket ${urlGlob} never opened by the app`,
          ));
        ws.send(message);
      },
      onMessage: (listener) => {
        listeners.push(listener);
      },
    };
  }

  async snapshot(projection: Adapters.DomProjection): Promise<Adapters.DomApparition> {
    const items = await this.readItems(projection);
    // A screenshot of a missing element would auto-wait for Playwright's timeout.
    const capture = items.length > 0 ? await this.captureFor(projection) : undefined;
    return { subject: projection.subject, items, capture, description: projection.description };
  }

  async isVisible(projection: Adapters.DomProjection): Promise<boolean> {
    const located = this.projectionLocator(projection);
    if (!located) return false;
    return this.duringSettledPage(async () => (await located.filter({ visible: true }).count()) > 0);
  }

  async click(locator: Adapters.SerializedLocator, options: { readonly actsOn?: Adapters.SerializedLocator } = {}): Promise<void> {
    const target = await this.beforeGesture('click', locator, options.actsOn === undefined ? {} : { actsOn: { located: this.locatorOf(options.actsOn).first(), designated: options.actsOn } });
    await target.click();
  }

  async fill(locator: Adapters.SerializedLocator, value: string): Promise<void> {
    const target = await this.beforeGesture('fill', locator, { value });
    await fillConcealingPasswords(target, value);
  }

  async select(locator: Adapters.SerializedLocator, option: string | readonly string[]): Promise<void> {
    const target = await this.beforeGesture('select', locator, { value: [option].flat().join(', ') });
    const asked = [option].flat();
    const criteria = await optionCriteria(target, asked);
    // What is no option yet is left as asked: the gesture waits for it, or says it is not one.
    await target.selectOption(criteria ?? asked);
  }

  // Acts on the focused element, given by focus or by a previous fill or click.
  async press(key: string): Promise<void> {
    await this.browserReplay?.beforeGesture({ verb: 'press', value: key });
    await this.page.keyboard.press(key);
  }

  async check(locator: Adapters.SerializedLocator): Promise<void> {
    const target = await this.beforeGesture('check', locator);
    await target.check();
  }

  async uncheck(locator: Adapters.SerializedLocator): Promise<void> {
    const target = await this.beforeGesture('uncheck', locator);
    await target.uncheck();
  }

  async hover(locator: Adapters.SerializedLocator): Promise<void> {
    const target = await this.beforeGesture('hover', locator);
    await target.hover();
  }

  // Focus asks no box: a control drawn over, its own input kept hidden, takes it all the same.
  async focus(locator: Adapters.SerializedLocator): Promise<void> {
    const target = await this.beforeGesture('focus', locator, { hiddenAllowed: true });
    await target.focus();
    // Playwright focuses an element that cannot receive focus without a word: the next key press would go elsewhere.
    // The element's own root, not the document: inside a web component, the document holds the host as active.
    if (!(await target.evaluate((element) => (element.getRootNode() as Document | ShadowRoot).activeElement === element))) {
      throw new Error('focus() reached an element that cannot receive focus. Give focus to the field or the control the key press is meant for.');
    }
  }

  // Not a gesture of the replay: nothing changes on the page, the next gesture shows the screen it waited for.
  async waitFor(locator: Adapters.SerializedLocator): Promise<void> {
    await this.onScreen(locator).waitFor({ state: 'visible' });
    this.browserReplay?.landmark(locator, this.page.url());
  }

  async clear(locator: Adapters.SerializedLocator): Promise<void> {
    const target = await this.beforeGesture('clear', locator);
    await target.clear();
  }

  async dragTo(source: Adapters.SerializedLocator, destination: Adapters.SerializedLocator): Promise<void> {
    const dropZone = this.onScreen(destination);
    const target = await this.beforeGesture('dragTo', source, { destination: { located: dropZone, designated: destination } });
    await target.dragTo(dropZone);
  }

  async close(): Promise<void> {
    await this.page?.close();
    await this.context?.close();
    await this.browser?.close();
  }

  // ── Replay ──────────────────────────────────────────────────────────

  /** Resolves the gesture's target and, when capturing, takes the keyframe just before the gesture. */
  private async beforeGesture(
    verb: Adapters.ReplayVerb,
    locator: Adapters.SerializedLocator,
    options: {
      readonly value?: string;
      readonly destination?: { readonly located: Locator; readonly designated: Adapters.SerializedLocator };
      readonly actsOn?: { readonly located: Locator; readonly designated: Adapters.SerializedLocator };
      readonly hiddenAllowed?: boolean;
    } = {},
  ): Promise<Locator> {
    const target = options.hiddenAllowed === true ? this.locatorOf(locator) : this.onScreen(locator);
    await this.browserReplay?.beforeGesture({
      verb,
      element: target,
      ...(options.actsOn !== undefined ? { targetLocator: options.actsOn.designated, actsOn: options.actsOn.located } : { targetLocator: locator }),
      ...(options.value !== undefined ? { value: options.value } : {}),
      ...(options.destination !== undefined ? { destination: options.destination.located, destinationLocator: options.destination.designated } : {}),
    });
    return target;
  }

  // Playwright evaluates a string as an expression and never calls it, hence the explicit call.
  // Short timeout: a missing target fails the gesture itself, the capture must not wait for it first.
  private pageScripting(): PageScripting<Locator> {
    return {
      run: <Result>(source: string, element?: Locator): Promise<Result> => {
        if (element === undefined) return this.page.evaluate(`(${source})()`) as Promise<Result>;
        const applied = new Function('element', `return (${source})(element);`) as (target: Element) => Result;
        return element.evaluate(applied, undefined, { timeout: 2000 });
      },
      locate: (projection) => this.elementsRead(projection, this.projectionLocator(projection)) ?? undefined,
      runOnAll: <Result>(source: string, elements: Locator): Promise<Result> => {
        const applied = new Function('elements', `return (${source})(elements);`) as (targets: Element[]) => Result;
        return elements.evaluateAll(applied);
      },
    };
  }

  // Intercepted responses are the faithful asset source; the replay capture re-downloads only what they missed.
  private collectReplayAssets(page: Page): void {
    const replay = this.browserReplay;
    if (replay === undefined) return;
    page.on('response', (response) => {
      replay.reached(response.url());
      if (!['stylesheet', 'font', 'image'].includes(response.request().resourceType())) return;
      replay.acceptResponse(response.url(), response.headers()['content-type'] ?? 'application/octet-stream', response.body());
    });
  }

  async countVisible(locator: Adapters.SerializedLocator): Promise<number> {
    return this.onScreen(locator).count();
  }

  private onScreen(locator: Adapters.SerializedLocator): Locator {
    return onScreen(this.page, locator);
  }

  private locatorOf(locator: Adapters.SerializedLocator): Locator {
    return resolvedLocator(this.page, locator);
  }

  private projectionLocator(projection: Adapters.DomProjection): Locator | null {
    if (projection.selectKind === 'css') return this.page.locator(projection.select);
    if (projection.selectKind === 'locator' && projection.locator) return this.locatorOf(projection.locator);
    return null;
  }

  // A state reads what is displayed, unless it tells by itself what is shown. A journal counts its elements in the page.
  private elementsRead<Found extends Locator | null>(projection: Adapters.DomProjection, found: Found): Found {
    const leftToThePage = found === null || projection.shownWhen !== undefined || projection.mode === 'journal';
    return leftToThePage ? found : (found.filter({ visible: true }) as Found);
  }

  private async readItems(projection: Adapters.DomProjection): Promise<readonly unknown[]> {
    const located = this.projectionLocator(projection);
    if (!located) {
      throw new Error(`Unreadable projection: ${projection.subject} (selectKind ${projection.selectKind}).`);
    }
    const found = projection.items === undefined ? located : located.locator(projection.items);
    const { data, shownWhen } = projection;
    return this.duringSettledPage(() =>
      this.elementsRead(projection, found).evaluateAll(
        (elements, [dataSource, shownSource]) => {
          const inPage = <Told>(source: string) => new Function('return (' + source + ')')() as (element: Element) => Told;
          const shown = shownSource === null ? elements : elements.filter(inPage<boolean>(shownSource));
          return shown.map(inPage<unknown>(dataSource));
        },
        [data, shownWhen ?? null] as const,
      ),
    );
  }

  // Shown in the report, never asserted. A CSS string captures another element than the one read (the
  // container of each item).
  private async captureFor(projection: Adapters.DomProjection, index?: number): Promise<string | undefined> {
    if (!projection.capture) return undefined;
    if (typeof projection.capture === 'string') return this.screenshot(this.page.locator(projection.capture).first());
    const located = this.projectionLocator(projection);
    if (!located) return undefined;
    return this.screenshot(index === undefined ? this.elementsRead(projection, located).first() : located.nth(index));
  }

  // Short timeout: a capture is a bonus, never a reason to block a step.
  private async screenshot(target: Locator): Promise<string | undefined> {
    const buffer = await target.screenshot({ type: 'png', timeout: 2000 }).catch(() => undefined);
    return buffer ? `data:image/png;base64,${buffer.toString('base64')}` : undefined;
  }

  // A real SPA redirects client-side right after a `goto` (auth guard): a DOM read during that navigation throws
  // "Execution context was destroyed". The redirect converges, so a few retries suffice.
  private async duringSettledPage<T>(read: () => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        return await read();
      } catch (error) {
        if (!String(error).includes('Execution context was destroyed')) throw error;
        lastError = error;
        await this.page.waitForLoadState('domcontentloaded').catch(() => undefined);
        await this.page.waitForTimeout(200);
      }
    }
    throw lastError;
  }

  // An init script, run by the browser on every document before its own scripts: a document the application
  // replaces by itself (classic form, identity provider return) keeps its journals heard.
  private async observeJournalsOnEveryDocument(): Promise<void> {
    for (const journal of this.journals) {
      if (journal.selectKind !== 'css') {
        throw new Error(`A journal must be expressible in CSS for the observer (${journal.subject}).`);
      }
    }
    if (this.journals.length === 0) return;
    await this.context!.addInitScript(
      observeJournalsInPage,
      this.journals.map((journal) => ({
        subject: journal.subject,
        selectCss: journal.select,
        dataSource: journal.data,
        description: journal.description,
      })),
    );
  }
}

function isPageGone(error: unknown): boolean {
  return error instanceof Error && error.message.includes('Execution context was destroyed');
}

