import { storageKey, indexedStore, type BrowserDatabaseDeclaration, type BrowserStorageDeclaration, type PresentReading, type ScreenPresence, type SessionCookie, type StorageArea, type StorageFormat, type StorageKeyDeclaration, type StorageKeysDeclarations, type StorageKeysGroup, type StoreDeclaration, type StoreDeclarations, type StoreOptions, type StoresGroup } from '../../src/index';
import type { Adapters } from '../../src/adapters';


/** Compiled, never run: a `@ts-expect-error` that stops being true, on a type that lets anything through, becomes an error itself. */
interface CartLine {
  readonly sku: string;
  readonly quantity: number;
}

const cartKeys = { cart: storageKey<CartLine[]>('cart') };
const cartStores = { lines: indexedStore<CartLine>('lines', { keyPath: 'sku' }) };

export const areas: readonly StorageArea[] = ['localStorage', 'sessionStorage', 'cookies'];
// @ts-expect-error — a database of the browser is no area of its storage.
export const unknownArea: StorageArea = 'indexedDB';

export const formats: readonly StorageFormat[] = ['json', 'text'];
// @ts-expect-error — a value is kept as JSON or as text.
export const unknownFormat: StorageFormat = 'yaml';

export const cartKey: StorageKeyDeclaration<CartLine[]> = { key: 'cart', format: 'json' };
// @ts-expect-error — a key says how its value is kept.
export const keyWithoutFormat: StorageKeyDeclaration<CartLine[]> = { key: 'cart' };

export const declaredKeys: StorageKeysDeclarations = cartKeys;
// @ts-expect-error — a key is declared, not only named.
export const namedKeys: StorageKeysDeclarations = { cart: 'cart' };

declare const keysGroup: StorageKeysGroup<typeof cartKeys>;
export const keptLines: Promise<CartLine[] | undefined> = keysGroup.cart.read();
// @ts-expect-error — an undeclared key does not exist.
void keysGroup.theme;

export const cartStorage: BrowserStorageDeclaration<typeof cartKeys> = { name: 'storage:cart', area: 'localStorage', keys: cartKeys };
// @ts-expect-error — a browser storage says in which area it keeps its keys.
export const storageOfNowhere: BrowserStorageDeclaration<typeof cartKeys> = { name: 'storage:cart', keys: cartKeys };

export const storeOptions: StoreOptions = { keyPath: 'sku', autoIncrement: false };
// @ts-expect-error — a store numbers its records or it does not.
export const spelledStoreOptions: StoreOptions = { autoIncrement: 'yes' };

export const linesStore: StoreDeclaration<CartLine> = { store: 'lines', options: storeOptions };
// @ts-expect-error — a store is declared with its options, none being an empty object.
export const storeWithoutOptions: StoreDeclaration<CartLine> = { store: 'lines' };

export const declaredStores: StoreDeclarations = cartStores;
// @ts-expect-error — a store is declared, not only named.
export const namedStores: StoreDeclarations = { lines: 'lines' };

declare const storesGroup: StoresGroup<typeof cartStores>;
export const storedLines: Promise<readonly CartLine[]> = storesGroup.lines.read();
// @ts-expect-error — an undeclared store does not exist.
void storesGroup.drafts;

export const cartDatabase: BrowserDatabaseDeclaration<typeof cartStores> = { name: 'storage:cart-db', databaseName: 'cart', version: 2, stores: cartStores };
// @ts-expect-error — a browser database names the database the application opens.
export const databaseOfNowhere: BrowserDatabaseDeclaration<typeof cartStores> = { name: 'storage:cart-db', stores: cartStores };

export const storeShape: Adapters.IndexedDbStoreShape = { name: 'lines', keyPath: 'sku' };
// @ts-expect-error — a store is created under its name.
export const namelessStore: Adapters.IndexedDbStoreShape = { keyPath: 'sku' };

export const databaseShape: Adapters.IndexedDbShape = { name: 'cart', version: 1, stores: [storeShape] };
// @ts-expect-error — the version of a database is a number.
export const spelledVersion: Adapters.IndexedDbShape = { name: 'cart', version: '1', stores: [storeShape] };

export const addToCart: Adapters.SerializedLocator = { kind: 'role', role: 'button', name: 'Add to cart', within: { kind: 'testId', value: 'product' } };
// @ts-expect-error — a locator names what the user sees, or a CSS selector.
export const unknownLocator: Adapters.SerializedLocator = { kind: 'xpath', value: '//button' };

export const toasts: Adapters.DomProjection = { subject: 'layout::toasts', select: '.toast', selectKind: 'css', data: '(element) => element.textContent', mode: 'journal', capture: false };
// @ts-expect-error — a projection reads what appears, or what stays.
export const projectionWithoutMode: Adapters.DomProjection = { subject: 'layout::toasts', select: '.toast', selectKind: 'css', data: '(element) => element.textContent', capture: false };

export const shownToast: Adapters.DomApparition = { subject: 'layout::toasts', items: [{ text: 'Order placed' }] };
// @ts-expect-error — an apparition gives the items it read.
export const emptyApparition: Adapters.DomApparition = { subject: 'layout::toasts' };

export const sessionCookie: SessionCookie = { value: 'token', httpOnly: true, sameSite: 'Lax' };
// @ts-expect-error — a browser knows three rules for the cookies of another origin.
export const unknownCookieRule: SessionCookie = { value: 'token', sameSite: 'Always' };

export const session: Adapters.SessionState = { cookies: { session: sessionCookie, theme: 'dark' }, localStorage: { token: 'token' } };
// @ts-expect-error — a session gives what localStorage holds.
export const sessionWithoutStorage: Adapters.SessionState = { cookies: { session: sessionCookie } };

export const offline: Adapters.BrowserConditions = { online: false, clock: '2026-03-01T10:00:00.000Z', screen: { width: 390, height: 844 } };
// @ts-expect-error — the size of a screen has two sides.
export const flatScreen: Adapters.BrowserConditions = { screen: { width: 390 } };

export const present: PresentReading = { readsPresent: true };
// @ts-expect-error — what reads the present says so.
export const past: PresentReading = { readsPresent: false };

export const presence: ScreenPresence = { projection: toasts };
// @ts-expect-error — what an observable shows on screen is a projection.
export const presenceBySelector: ScreenPresence = { projection: '.toast' };

export const browser: Adapters.BrowserClient = {
  open: async () => undefined,
  navigate: async () => undefined,
  currentUrl: async () => '/cart',
  snapshot: async () => shownToast,
  isVisible: async () => true,
  click: async () => undefined,
  fill: async () => undefined,
  select: async () => undefined,
  close: async () => undefined,
};
// @ts-expect-error — a browser client reads a projection to an apparition.
export const browserOfTexts: Adapters.BrowserClient = { ...browser, snapshot: async () => 'Order placed' };

export const verbs: readonly Adapters.ReplayVerb[] = ['click', 'fill', 'select', 'check', 'uncheck', 'hover', 'focus', 'clear', 'press', 'dragTo', 'navigate', 'receive'];
// @ts-expect-error — the replay plays the gestures of the library.
export const unknownVerb: Adapters.ReplayVerb = 'swipe';

export const box: Adapters.ReplayBox = { x: 10, y: 20, width: 80, height: 24 };
// @ts-expect-error — a box has a place and a size.
export const flatBox: Adapters.ReplayBox = { x: 10, y: 20 };

export const target: Adapters.ReplayTarget = { nodeId: 12, box };
// @ts-expect-error — the replay finds an element by the number of its node.
export const targetBySelector: Adapters.ReplayTarget = { nodeId: '#add-to-cart' };

export const gesture: Adapters.ReplayGesture = { verb: 'click', target, targetLocator: addToCart };
// @ts-expect-error — a gesture lands somewhere, nowhere being an empty target.
export const gestureOfNowhere: Adapters.ReplayGesture = { verb: 'click' };

export const highlight: Adapters.ReplayHighlight = { nodeId: 12, matched: true };
// @ts-expect-error — a highlight tells the element retained from the ones only read.
export const unsureHighlight: Adapters.ReplayHighlight = { nodeId: 12 };

export const outcome: Adapters.OutcomeHighlight = { projection: toasts, items: [{ text: 'Order placed' }] };
// @ts-expect-error — what an assertion read is the projection it consulted.
export const outcomeOfNothing: Adapters.OutcomeHighlight = { items: [{ text: 'Order placed' }] };

export const dialog: Adapters.ReplayOverlay = { role: 'dialog', name: 'Your cart', trigger: { role: 'button', name: 'Cart' } };
// @ts-expect-error — an open dialog is named.
export const namelessDialog: Adapters.ReplayOverlay = { role: 'dialog' };

export const button: Adapters.ReplayInteractive = { nodeId: 12, role: 'button', name: 'Add to cart', structure: 'main/button', overlay: dialog };
// @ts-expect-error — an element of a screen says where it stands in the page.
export const buttonOfNowhere: Adapters.ReplayInteractive = { nodeId: 12, role: 'button', name: 'Add to cart' };

export const screenFacts: Adapters.ReplayScreenFacts = { scopeRoots: ['main'], cut: true, inShadow: 2 };
// @ts-expect-error — an inventory kept whole says nothing of a cut.
export const uncutFacts: Adapters.ReplayScreenFacts = { cut: false };

export const keyframe: Adapters.DomKeyframe = {
  moment: 'gesture',
  gesture,
  url: 'http://localhost/cart',
  viewport: { width: 1280, height: 720 },
  scroll: { x: 0, y: 0 },
  snapshot: {},
  interactives: [button],
  screen: screenFacts,
};
// @ts-expect-error — a keyframe is taken before a gesture, or on an outcome.
export const keyframeOfNoMoment: Adapters.DomKeyframe = { ...keyframe, moment: 'load' };

export const assets: Adapters.ReplayAssets = { byUrl: { '/lamp.png': 'hash' }, contents: { hash: { contentType: 'image/png', base64: 'AAAA' } }, missing: [] };
// @ts-expect-error — the assets that could not be collected are told, never hidden.
export const assetsWithoutGaps: Adapters.ReplayAssets = { byUrl: {}, contents: {} };

declare const capture: Adapters.ReplayCapture;
export const capturedAssets: Promise<Adapters.ReplayAssets> = capture.assets();
// @ts-expect-error — a capture gives keyframes, never a video.
void capture.video;
