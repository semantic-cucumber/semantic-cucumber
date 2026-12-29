import { BROWSER_CONDITIONS, type BrowserClient, type ContentFilter, type BrowserConditions, type Locale, type DomProjection, type DomApparition, type IndexedDbShape, type SerializedLocator, type SessionState, type StorageArea } from './browser-client';
import type { ReplayCapture } from './replay';
import { JournalObservable } from '../core/journal';
import type { Observable, ObservableForm } from '../core/system';
import { SharedOpening } from '../drivers/shared-opening';
import { BUILT_BY_SEMANTIC_CUCUMBER } from '../core/built-by-library';

/**
 * The DOM is to a front end what the database is to a back end. A journal (a toast) appears then goes: it is caught on
 * appearance by a mutation observer set at baseline, like a WebSocket push, so its delta is exact. A state (a section,
 * a modal) stays and is read as a snapshot, like a table. Journal projections must be registered before `watch`, so
 * that their observers are set in time.
 */
export class BrowserDriver {
  private readonly apparitions: DomApparition[] = [];
  private readonly journals: DomProjection[] = [];
  private readonly journalCache = new Map<string, JournalObservable<unknown>>();
  private readonly opening = new SharedOpening(() =>
    this.client.open(this.journals, (apparition) => {
      this.apparitions.push(apparition);
    }),
  );

  /** @internal */
  static of(client: BrowserClient): BrowserDriver {
    return new BrowserDriver(client);
  }

  private constructor(private readonly client: BrowserClient) {}

  /** How long a gesture of the client waits for its element, when the client says so. */
  get gestureTimeout(): number | undefined {
    return this.client.gestureTimeout;
  }

  /** Only journal projections are set ahead: a missed toast cannot be caught later, a state is read on demand. */
  register(projection: DomProjection): void {
    if (projection.mode === 'journal') this.journals.push(projection);
  }

  private refuseUnappliedFilters(...locators: readonly (SerializedLocator | undefined)[]): void {
    if (this.client.filtersByContent === true) return;
    const filtered = locators.find(holdsContentFilter);
    if (filtered !== undefined) throw unappliedFilter(filtered);
  }

  /** Memoized like `PushDriver.watch`: pages share one DOM surface, and a second opening would double each appearance. */
  watch(): Promise<void> {
    return this.opening.get();
  }

  /**
   * Between campaigns, not between scenarios: an act is scoped by mark, and emptying during an observation fails the
   * delta rather than skewing it (see `JournalObservable.since`).
   */
  reset(): void {
    this.apparitions.length = 0;
  }

  collected(): readonly DomApparition[] {
    return this.apparitions;
  }

  navigate(url: string): Promise<void> {
    return this.client.navigate(url);
  }

  currentUrl(): Promise<string> {
    return this.client.currentUrl();
  }

  /** Every SPA has a URL, so the library provides it: a redirection becomes a shown effect. */
  route(): SnapshotObservable {
    return SnapshotObservable.of(
      'dom:route',
      async () => ({ subject: 'route', items: [{ route: pathAndQueryOf(await this.currentUrl()) }] }),
      undefined,
      // The route says which page is on screen, though no element carries it.
      {},
    );
  }

  /** `localStorage`, one `{ key, value }` row per entry. */
  localStorage(): SnapshotObservable {
    return this.storageRows('localStorage', 'dom:storage');
  }

  /** `sessionStorage`, one `{ key, value }` row per entry. */
  sessionStorage(): SnapshotObservable {
    return this.storageRows('sessionStorage', 'dom:sessionStorage');
  }

  private storageRows(area: Exclude<StorageArea, 'cookies'>, name: string): SnapshotObservable {
    return SnapshotObservable.of(name, async () => ({
      subject: 'storage',
      items: Object.entries(await this.storageArea(area)).map(([key, value]) => ({ key, value })),
    }));
  }

  /** What one area of the browser keeps, as a flat map: the keys of a `Systems.BrowserStorage` read it. */
  storageArea(area: StorageArea): Promise<Record<string, string>> {
    const { read } = STORAGE_AREA_METHODS[area];
    return this.storageFacet(read, `read ${area}`).call(this.client);
  }

  /** Written before the scenario loads the app, which then starts from what a returning visitor brings. */
  async seedStorageArea(area: StorageArea, entries: Record<string, string>): Promise<void> {
    const { seed } = STORAGE_AREA_METHODS[area];
    if (seed === 'seedCookie') {
      const seedCookie = this.storageFacet('seedCookie', `write ${area}`);
      for (const [name, value] of Object.entries(entries)) await seedCookie.call(this.client, name, value);
      return;
    }
    await this.storageFacet(seed, `write ${area}`).call(this.client, entries);
  }

  indexedDbRecords(database: string, store: string): Promise<readonly unknown[]> {
    return this.storageFacet('readIndexedDb', 'read IndexedDB').call(this.client, database, store);
  }

  seedIndexedDb(database: IndexedDbShape, store: string, records: readonly unknown[]): Promise<void> {
    return this.storageFacet('seedIndexedDb', 'write IndexedDB').call(this.client, database, store, records);
  }

  async applyConditions(conditions: BrowserConditions): Promise<void> {
    const unknown = Object.keys(conditions).filter((name) => !(BROWSER_CONDITIONS as readonly string[]).includes(name));
    if (unknown.length > 0) {
      throw new Error(`The browser knows no condition ${unknown.map((name) => `"${name}"`).join(', ')}: it knows ${BROWSER_CONDITIONS.join(', ')}.`);
    }
    const applyConditions = this.client.applyConditions;
    if (applyConditions === undefined) {
      throw new Error(
        'The browser client does not implement applyConditions(): a Given.BrowserIs cannot set the clock, the network, ' +
          'the screen or the permissions without it. The Playwright reference client has it.',
      );
    }
    await applyConditions.call(this.client, conditions);
  }

  async useLocale(locale: Locale): Promise<void> {
    if (this.client.useLocale !== undefined) return this.client.useLocale(locale);
    if (locale.language === undefined && locale.timezone === undefined) return;
    throw new Error('The browser client does not implement useLocale(), which an actor given a language or a time zone needs.');
  }

  private storageFacet<K extends StorageFacet>(facet: K, purpose: string): NonNullable<BrowserClient[K]> {
    const method = this.client[facet];
    if (method === undefined) {
      throw new Error(
        `The browser client does not implement ${facet}(): the library cannot ${purpose} without it, for ` +
          'Browser.localStorage, Browser.sessionStorage, Browser.cookies, a Systems.BrowserStorage or a Systems.BrowserDatabase. A corpus that ' +
          'does not use them does not need to implement it; the Playwright reference client has it.',
      );
    }
    return method as NonNullable<BrowserClient[K]>;
  }

  /** One `{ name, value }` row per cookie. */
  cookies(): SnapshotObservable {
    return SnapshotObservable.of('dom:cookies', async () => ({
      subject: 'cookies',
      items: Object.entries(await this.storageArea('cookies')).map(([name, value]) => ({ name, value })),
    }));
  }

  async settled(): Promise<void> {
    await this.client.settled?.();
  }

  /** How many elements the locator finds on screen, or nothing when the client does not count. */
  async visibleMatches(locator: SerializedLocator): Promise<number | undefined> {
    this.refuseUnappliedFilters(locator);
    return this.client.countVisible?.(locator);
  }

  async click(locator: SerializedLocator, options: { readonly actsOn?: SerializedLocator } = {}): Promise<void> {
    this.refuseUnappliedFilters(locator);
    if (options.actsOn !== undefined) this.refuseUnappliedFilters(options.actsOn);
    return options.actsOn === undefined ? this.client.click(locator) : this.client.click(locator, { actsOn: options.actsOn });
  }

  async fill(locator: SerializedLocator, value: string): Promise<void> {
    this.refuseUnappliedFilters(locator);
    return this.client.fill(locator, value);
  }

  async select(locator: SerializedLocator, option: string | readonly string[]): Promise<void> {
    this.refuseUnappliedFilters(locator);
    return this.client.select(locator, option);
  }

  async press(key: string): Promise<void> {
    if (this.client.press === undefined) {
      throw new Error(
        'The browser client does not implement press(): the `actor.press` gesture requires this ' +
          'client to be able to press a key (page.keyboard.press).',
      );
    }
    return this.client.press(key);
  }

  async check(locator: SerializedLocator): Promise<void> {
    if (this.client.check === undefined) {
      throw new Error('The browser client does not implement check(): the `actor.check` gesture requires it.');
    }
    this.refuseUnappliedFilters(locator);
    return this.client.check(locator);
  }

  async uncheck(locator: SerializedLocator): Promise<void> {
    if (this.client.uncheck === undefined) {
      throw new Error('The browser client does not implement uncheck(): the `actor.uncheck` gesture requires it.');
    }
    this.refuseUnappliedFilters(locator);
    return this.client.uncheck(locator);
  }

  async hover(locator: SerializedLocator): Promise<void> {
    if (this.client.hover === undefined) {
      throw new Error('The browser client does not implement hover(): the `actor.hover` gesture requires it.');
    }
    this.refuseUnappliedFilters(locator);
    return this.client.hover(locator);
  }

  async focus(locator: SerializedLocator): Promise<void> {
    if (this.client.focus === undefined) {
      throw new Error('The browser client does not implement focus(): the `actor.focus` gesture requires it.');
    }
    this.refuseUnappliedFilters(locator);
    return this.client.focus(locator);
  }

  async waitFor(locator: SerializedLocator): Promise<void> {
    if (this.client.waitFor === undefined) {
      throw new Error('The browser client does not implement waitFor(): the `actor.waitFor` gesture requires it.');
    }
    this.refuseUnappliedFilters(locator);
    return this.client.waitFor(locator);
  }

  async clear(locator: SerializedLocator): Promise<void> {
    if (this.client.clear === undefined) {
      throw new Error('The browser client does not implement clear(): the `actor.clear` gesture requires it.');
    }
    this.refuseUnappliedFilters(locator);
    return this.client.clear(locator);
  }

  async dragTo(source: SerializedLocator, destination: SerializedLocator): Promise<void> {
    if (this.client.dragTo === undefined) {
      throw new Error('The browser client does not implement dragTo(): the `actor.dragTo` gesture requires it.');
    }
    this.refuseUnappliedFilters(source, destination);
    return this.client.dragTo(source, destination);
  }

  /** Unlike a journal, nothing is set ahead nor accumulated: the projection is read again in the page at each measure. */
  state(projection: DomProjection): SnapshotObservable {
    return SnapshotObservable.of(
      `dom:${projection.subject}`,
      async () => {
        this.refuseUnappliedFilters(projection.locator);
        return this.client.snapshot(projection);
      },
      projection.items === undefined ? shownWhenRead : () => this.client.isVisible(projection),
      { projection },
    );
  }

  /**
   * Memoized per subject: the observation tracks reads by instance identity, and without it the watched instance and
   * the asserted one (`Layout.toasts` in a `Then.Fact`) differ, so an asserted toast counted as never read. The
   * observable holds no state, so sharing it is safe.
   */
  journal(subject: string): JournalObservable<unknown> {
    const memoized = this.journalCache.get(subject);
    if (memoized !== undefined) return memoized;

    const observable = new ApparitionObservable(
      `dom:${subject}`,
      () => this.apparitions.filter((apparition) => apparition.subject === subject),
      // Looked up on read: a step definition may reach the journal before its page registers it.
      () => this.journals.find((journal) => journal.subject === subject),
    );
    this.journalCache.set(subject, observable);
    return observable;
  }

  /** Unlike `reset()`, which empties the journal collector, this resets the client's page state. */
  async resetState(): Promise<void> {
    await this.client.reset?.();
  }

  readSession(): Promise<SessionState> {
    return this.sessionFacet('readSession').call(this.client);
  }

  readsSession(): boolean {
    return this.client.readSession !== undefined;
  }

  applySession(session: SessionState): Promise<void> {
    return this.sessionFacet('applySession').call(this.client, session);
  }

  removeSession(session: SessionState): Promise<void> {
    return this.sessionFacet('removeSession').call(this.client, session);
  }

  private sessionFacet<K extends 'readSession' | 'applySession' | 'removeSession'>(
    facet: K,
  ): NonNullable<BrowserClient[K]> {
    const method = this.client[facet];
    if (method === undefined) {
      throw new Error(
        `The browser client does not implement ${facet}(): the library cannot set the session ` +
          'of an actor that presents one (credentials().cookies, authenticate()). Implement ' +
          'readSession/applySession/removeSession, or use the Playwright reference client.',
      );
    }
    return method as NonNullable<BrowserClient[K]>;
  }

  /** The client's replay capture, undefined when the client does not capture. */
  replay(): ReplayCapture | undefined {
    return this.client.replay;
  }

  close(): Promise<void> {
    return this.client.close();
  }
}

type StorageFacet = 'readLocalStorage' | 'seedLocalStorage' | 'readSessionStorage' | 'seedSessionStorage' | 'readCookies' | 'seedCookie' | 'readIndexedDb' | 'seedIndexedDb';

const STORAGE_AREA_METHODS: Readonly<Record<StorageArea, { readonly read: 'readLocalStorage' | 'readSessionStorage' | 'readCookies'; readonly seed: 'seedLocalStorage' | 'seedSessionStorage' | 'seedCookie' }>> = {
  localStorage: { read: 'readLocalStorage', seed: 'seedLocalStorage' },
  sessionStorage: { read: 'readSessionStorage', seed: 'seedSessionStorage' },
  cookies: { read: 'readCookies', seed: 'seedCookie' },
};

/**
 * The expected redirection is written without the origin, so the comparison does not depend on the test server's host
 * or port. A URL that `URL` refuses is returned as is.
 */
function pathAndQueryOf(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
}

/**
 * What an observable shows on screen, duck-typed like `capture()`: present on DOM observables only.
 * The replay keeps a keyframe for an assertion that read the screen and marks `projection`.
 */
export interface ScreenPresence {
  readonly projection?: DomProjection;
}

/** A page's journal (a toast, a list that grows): declared by `pages`, not by `systems`. */
export function isPageJournal(value: unknown): boolean {
  return value instanceof ApparitionObservable;
}

class ApparitionObservable extends JournalObservable<unknown> {
  /** What appeared during the act, even gone since: not what is shown now. */
  readonly semanticFamily = 'shown' as const;

  constructor(
    readonly name: string,
    private readonly read: () => readonly DomApparition[],
    private readonly projectionOf: () => DomProjection | undefined,
  ) {
    super();
  }

  get screen(): ScreenPresence {
    const projection = this.projectionOf();
    return projection === undefined ? {} : { projection };
  }

  protected entries(): readonly unknown[] {
    return this.read().flatMap((apparition) => apparition.items);
  }

  /** Duck-typed: the effects pipeline shows it when present, never asserts on it. */
  capture(): string | undefined {
    const apparitions = this.read();
    return apparitions[apparitions.length - 1]?.capture;
  }

  description(): string | undefined {
    const apparitions = this.read();
    return apparitions[apparitions.length - 1]?.description;
  }
}

/**
 * An observable whose mark freezes nothing: it reads what is there now. What it shows is a state (`.holdsIn`),
 * never a change: a section already shown before the act would pass a `.changedIn`.
 */
export interface PresentReading {
  readonly readsPresent: true;
}

/**
 * Its form is `state` like a table, but its delta is not a row diff: it is the present, read again at each
 * measure, so a `within` replays the reading until the rendering satisfies it.
 */
export class SnapshotObservable implements Observable<null, readonly unknown[]>, PresentReading {
  readonly [BUILT_BY_SEMANTIC_CUCUMBER] = true as const;

  readonly form: ObservableForm = 'state';
  readonly readsPresent = true;
  readonly semanticFamily = 'state' as const;
  private lastCapture: string | undefined;
  private lastDescription: string | undefined;
  private shownAtLastRead: boolean | undefined;

  /** Duck-typed: without it, `.shown` and `.not.shown` fall back to empty or not. */
  readonly visible?: () => Promise<boolean>;

  /** What it shows on screen, when it reads the DOM (duck-typed, see `ScreenPresence`). */
  readonly screen?: ScreenPresence;

  /** @internal */
  static of(name: string, readNow: () => Promise<DomApparition>, tellShown?: TellShown, screen?: ScreenPresence): SnapshotObservable {
    return new SnapshotObservable(name, readNow, tellShown, screen);
  }

  private constructor(
    readonly name: string,
    private readonly readNow: () => Promise<DomApparition>,
    private readonly tellShown?: TellShown,
    screen?: ScreenPresence,
  ) {
    if (tellShown !== undefined) this.visible = () => this.takeShownAtLastRead();
    if (screen !== undefined) this.screen = screen;
  }

  async mark(): Promise<null> {
    return null;
  }

  async since(_mark: null): Promise<readonly unknown[]> {
    const apparition = await this.readNow();
    this.lastCapture = apparition.capture;
    this.lastDescription = apparition.description;
    this.shownAtLastRead = await this.tellShown?.(apparition);
    return apparition.items;
  }

  // The check that follows a read decides on what was told with it, once: a later one reads the page again.
  private async takeShownAtLastRead(): Promise<boolean> {
    const told = this.shownAtLastRead;
    this.shownAtLastRead = undefined;
    return told ?? (await this.tellShown?.(await this.readNow())) ?? false;
  }

  capture(): string | undefined {
    return this.lastCapture;
  }

  description(): string | undefined {
    return this.lastDescription;
  }
}

/** Whether a state is on screen, told with what was just read of it. */
type TellShown = (read: DomApparition) => boolean | Promise<boolean>;

// A reading holds only what is on screen: nothing read, nothing shown.
const shownWhenRead: TellShown = (read) => read.items.length > 0;

function holdsContentFilter(locator: SerializedLocator | undefined): boolean {
  return locator !== undefined && (locator.has !== undefined || holdsContentFilter(locator.within));
}

function unappliedFilter(locator: SerializedLocator | undefined): Error {
  const texts = filtersOf(locator).map((filter) => `"${filter.text}"`).join(', ');
  return new Error(
    `The browser client does not set filtersByContent: it would act on the first element instead of the one holding ${texts}. ` +
      'Apply SerializedLocator.has in the client and set filtersByContent, or use the Playwright reference client.',
  );
}

function filtersOf(locator: SerializedLocator | undefined): readonly ContentFilter[] {
  return locator === undefined ? [] : [...(locator.has ?? []), ...filtersOf(locator.within)];
}
