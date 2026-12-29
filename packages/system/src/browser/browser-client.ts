import type { Adapters } from '../adapters';
import type { ReplayCapture } from './replay';

export type SerializedLocator = Adapters.SerializedLocator;

export interface ContentFilterShape {
  readonly select: string;
  readonly text: string;
}

export type ContentFilter = Adapters.ContentFilter;

export interface DomProjectionShape {
  /** Page-scoped: `${page}::${key}`, e.g. `layout::toasts`. */
  readonly subject: string;

  /**
   * A CSS/Playwright string the client resolves with `locator`, opaque to the library. Empty when
   * `selectKind: 'locator'`.
   */
  readonly select: string;

  readonly selectKind: 'css' | 'locator';

  /** Present if and only if `selectKind: 'locator'`. */
  readonly locator?: SerializedLocator;

  /**
   * CSS of the items read inside each element of the scope — a table's rows, a tab bar's tabs.
   * Absent: the scope's own elements are the items.
   */
  readonly items?: string;

  /** The serialized body of `(element) => object`, run on each already resolved node. */
  readonly data: string;

  /**
   * The serialized body of `(element) => boolean`, run in the page: which of the elements found are shown, and read.
   * Absent, the client's own truth decides, the elements it sees displayed. A box drawn by its label is one the
   * browser does not display and the user sees.
   */
  readonly shownWhen?: string;

  /** `journal` for what appears then goes (a toast, caught on appearance), `state` for what stays (read after the act). */
  readonly mode: 'journal' | 'state';

  /**
   * Opt-in. `true` captures the `select` target; a serialized `(dom) => Element` captures another element, e.g. the
   * whole container of the items read. The client returns a data URI: the library never sees a pixel.
   */
  readonly capture: boolean | string;

  readonly description?: string;
}

export type DomProjection = Adapters.DomProjection;

export interface DomApparitionShape {
  readonly subject: string;

  readonly items: readonly unknown[];

  /** A data URI of a bounded thumbnail, when the selector asked for one. */
  readonly capture?: string;

  readonly description?: string;
}

export type DomApparition = Adapters.DomApparition;

/** A cookie with what decides where it goes: given as a bare value, it is set on the application's address. */
export interface SessionCookie {
  readonly value: string;
  readonly domain?: string;
  readonly path?: string;
  /** Seconds since the epoch; absent for a cookie that ends with the browser. */
  readonly expires?: number;
  readonly httpOnly?: boolean;
  readonly secure?: boolean;
  readonly sameSite?: 'Strict' | 'Lax' | 'None';
}

export interface BrowserConditionsShape {
  /** The instant the page reads as now, fixed: ISO 8601 or milliseconds since the epoch. Timers still run. */
  readonly clock?: string | number;
  /** `false`: the page loads, then the network is cut, mocks included; a page cannot load offline. */
  readonly online?: boolean;
  /** The permissions granted to the application's origin, as the browser names them (`geolocation`, `notifications`). */
  readonly permissions?: readonly string[];
  readonly screen?: { readonly width: number; readonly height: number };
}

export type BrowserConditions = Adapters.BrowserConditions;

export const BROWSER_CONDITIONS: readonly (keyof BrowserConditions)[] = ['clock', 'online', 'permissions', 'screen'];

/** Where a `Systems.BrowserStorage` keeps its keys. */
export type StorageArea = 'localStorage' | 'sessionStorage' | 'cookies';

export interface IndexedDbShapeShape {
  readonly name: string;
  readonly version: number;
  readonly stores: readonly IndexedDbStoreShape[];
}

export type IndexedDbShape = Adapters.IndexedDbShape;

export interface IndexedDbStoreShapeShape {
  readonly name: string;
  readonly keyPath?: string;
  readonly autoIncrement?: boolean;
}

export type IndexedDbStoreShape = Adapters.IndexedDbStoreShape;

export interface SessionStateShape {
  readonly cookies: Readonly<Record<string, string | SessionCookie>>;
  /** `localStorage`. */
  readonly localStorage: Readonly<Record<string, string>>;
  /** Where MSAL and oidc-client-ts keep their tokens by default. */
  readonly sessionStorage?: Readonly<Record<string, string>>;
}

export type SessionState = Adapters.SessionState;

export type Locale = Adapters.Locale;

export interface BrowserClientShape {
  /** How long a gesture waits for its element before the client fails it, when the client says so. */
  readonly gestureTimeout?: number;

  /**
   * Set by a client that applies `SerializedLocator.has`. A client that ignored it would act on the first element of
   * the list, so the library refuses such a locator before a client that does not set it.
   */
  readonly filtersByContent?: true;

  /**
   * Sets one mutation observer per `journal` projection. Called before the first scenario: an observer set after the
   * act would miss the toast it raised, dismissed in the meantime.
   */
  open(
    journals: readonly DomProjection[],
    onApparition: (apparition: DomApparition) => void,
  ): Promise<void>;

  /**
   * Journal observers set by `open` must survive navigation: when the document reloads (a full `goto`, not an SPA
   * route change), the client sets them again, or no appearance is caught afterwards.
   */
  navigate(url: string): Promise<void>;

  /**
   * Resolves once the page opened has done its loading calls, a page that renders after them included, bounded so that
   * a page that keeps calling never blocks. Without it, the first gesture on an opened page measures the screen as it
   * stands then, which a page still rendering makes too early.
   */
  settled?(): Promise<void>;

  currentUrl(): Promise<string>;

  /**
   * `localStorage` as a flat map. Optional, unlike `currentUrl`: only a corpus that observes the storage needs
   * it; without it `Browser.localStorage` throws a clear sentence.
   */
  readLocalStorage?(): Promise<Record<string, string>>;

  /**
   * Writes these `localStorage` entries, the others kept. Optional for the same reason: only a corpus that declares a
   * `Systems.BrowserStorage` and sets it in a `Given` needs it.
   */
  seedLocalStorage?(entries: Record<string, string>): Promise<void>;

  /** `sessionStorage`, like `readLocalStorage` and `seedLocalStorage`: only a corpus declaring an `area: 'sessionStorage'` needs them. */
  readSessionStorage?(): Promise<Record<string, string>>;
  seedSessionStorage?(entries: Record<string, string>): Promise<void>;

  /** A cookie that is not a session, set on the application's address: what an `area: 'cookies'` key writes. */
  seedCookie?(name: string, value: string): Promise<void>;

  /** The records of an IndexedDB store; none when the database or the store does not exist. */
  readIndexedDb?(database: string, store: string): Promise<readonly unknown[]>;

  /**
   * Puts these records in the store, creating the database at its declared version with every declared store when the
   * app has not yet: the app, loaded after, then finds the database it opens.
   */
  seedIndexedDb?(database: IndexedDbShape, store: string, records: readonly unknown[]): Promise<void>;

  /**
   * Plays the scenario under these conditions, until `reset` gives the browser back its own. Optional: only a corpus
   * writing `Given.BrowserIs` needs it.
   */
  applyConditions?(conditions: BrowserConditions): Promise<void>;

  /**
   * Takes this language and time zone on the pages it shows, what is left out being the configured one, until the next
   * call or `reset`. Optional: only a corpus giving an actor `useLocale` needs it.
   */
  useLocale?(locale: Locale): Promise<void>;

  /** Optional for the same reason as `readLocalStorage`; without it `Browser.cookies` throws a clear sentence. */
  readCookies?(): Promise<Record<string, string>>;

  /**
   * Cookies (`httpOnly` included) and `localStorage`, read before and after a login to capture the difference.
   * Optional: without them, an actor that presents a session throws a clear sentence on the first gesture.
   */
  readSession?(): Promise<SessionState>;
  applySession?(session: SessionState): Promise<void>;
  /** Removes only these keys: a preference set beside the session stays. */
  removeSession?(session: SessionState): Promise<void>;

  /**
   * What the elements shown read, in the order of the page: those the client sees displayed (Playwright: a box that
   * is not empty, no `visibility: hidden`), or those the projection tells shown (`shownWhen`). A copy the page keeps
   * hidden is left out, as a gesture leaves it out.
   */
  snapshot(projection: DomProjection): Promise<DomApparition>;

  /**
   * Whether one element at least of the scope is displayed, whichever comes first in the page. Asked for a projection
   * that reads `items`, whose scope is on screen before it has any: an element without items is shown when read.
   */
  isVisible(projection: DomProjection): Promise<boolean>;

  /**
   * How many elements the locator finds on screen, one the browser does not display left out (`display: none`,
   * `visibility: hidden`, an empty box): a copy kept for another screen size cannot be acted on. The library reads it
   * before each gesture and fails one whose locator finds several, rather than act on the first: the test would
   * depend on the order the page shows them in. Without it, the library leaves the guard to the gesture itself.
   */
  countVisible?(locator: SerializedLocator): Promise<number>;

  /**
   * Every gesture below acts on the one element its locator finds on screen. Found several, it fails and acts on none
   * of them, either by itself (Playwright: its strict mode, never `.first()`) or because the client counts them
   * (`countVisible`) and the library refuses the gesture first. A reading (`snapshot`) gives every element shown.
   *
   * The client resolves the locator and clicks with full actionability. `actsOn` names the element the click acts on
   * when it lands elsewhere, the radio a label or a star beside it checks: the replay frames the element clicked and
   * records the one acted on, for the coverage. A client may ignore it; the click is the same.
   */
  click(locator: SerializedLocator, options?: { readonly actsOn?: SerializedLocator }): Promise<void>;

  fill(locator: SerializedLocator, value: string): Promise<void>;

  /**
   * `option`, by value else by label. A list, for a `<select multiple>` alone: the selection becomes exactly it.
   */
  select(locator: SerializedLocator, option: string | readonly string[]): Promise<void>;

  /**
   * Acts on the focused element (`page.keyboard.press`), given by `focus` or by a previous gesture. Optional, like the
   * other verbs: without it the driver throws a clear sentence instead of staying silent.
   */
  press?(key: string): Promise<void>;

  /** Idempotent: `check` ensures the box is checked whatever its state. */
  check?(locator: SerializedLocator): Promise<void>;
  uncheck?(locator: SerializedLocator): Promise<void>;

  hover?(locator: SerializedLocator): Promise<void>;

  /** Gives focus without clicking, and refuses an element that cannot receive it: the next key press would go elsewhere. */
  focus?(locator: SerializedLocator): Promise<void>;

  /** Waits for the target to be shown, as long as a gesture waits for its element, and does nothing to it. */
  waitFor?(locator: SerializedLocator): Promise<void>;

  /** Not `fill('')`: selects then erases, the user's gesture to start from an empty field. */
  clear?(locator: SerializedLocator): Promise<void>;

  /** The client owns the duration (press, move, release). */
  dragTo?(source: SerializedLocator, destination: SerializedLocator): Promise<void>;

  /**
   * Resets what persists between scenarios in a shared browser, called by the library's per-scenario reset.
   * Without it, isolation stays with the corpus (a `Before` hook).
   */
  reset?(): Promise<void>;

  /**
   * Replay capture — present only when the client was asked to capture.
   * Optional and opt-in: snapshotting the DOM before each gesture has a cost no test needs.
   */
  readonly replay?: ReplayCapture;

  close(): Promise<void>;
}

export type BrowserClient = Adapters.BrowserClient;
