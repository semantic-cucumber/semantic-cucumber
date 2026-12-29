import type { JournalObservable, PresentReading } from '@semantic-cucumber/system';
import type { ManyChoices } from './elements/choice/dropdown';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { browserDriver, optionalBrowserDriver, replayCapture } from '@semantic-cucumber/system/internal';
import { declaredAccessOf, PageRole, withWrittenRoute, type PageAccessDefinition } from '../../vocabulary/page-access';
import { declaredScopeOf, LAYOUT_ROUTE, WHOLE_SCREEN } from '../../vocabulary/page-scope';
import { By } from './elements/locators';
import { PAGE_ATTRIBUTES, type AnyPage, type PageAttributes, type PageScope, type RoutedPage } from './page/page-attributes';
import { noteDeclaredSelectors, noteScopes, noteTarget } from './elements/declared-containers';
import { listedScopesOf } from './page/listed-scopes';
import { withRows, type ListRows, type RowsDeclaration } from './elements/list-rows';
import { deferredHandle, Dom, isSelector, Kind, withElement, type ElementHandle, type Locator, type Selector } from './elements/dom';

export { By };
export {
  ACTION_KINDS,
  Dom,
  Kind,
  KIND_ICON,
  elementGiven,
  elementOf,
  isLocator,
  locatorOf,
  type Actionable,
  type ActionOption,
  type ActionSelector,
  type ActionTarget,
  type ElementGestures,
  type ElementHandle,
  type ChoiceHandle,
  type DialogHandle,
  type DisclosureHandle,
  type ElementOptions,
  type ElementTarget,
  type Locator,
  type ReadingOf,
  type Selector,
  type ToasterSelector,
} from './elements/dom';

export { PageRole } from '../../vocabulary/page-access';
export type { PlainLocator } from './elements/locators';
export type { AriaRole } from './elements/aria-roles';
export type { WholeScreen } from '../../vocabulary/page-scope';
export type { AnyPage, PageScope, ScopeRoot } from './page/page-attributes';

function defaultModeOf(kind: Kind): Adapters.DomProjection['mode'] {
  return kind === Kind.TOASTER ? 'journal' : 'state';
}

function modeOf(selector: Pick<Selector, 'kind' | 'read'>): Adapters.DomProjection['mode'] {
  return selector.read ?? defaultModeOf(selector.kind);
}

/** What an element shows at this instant, read again at each look: a state, never a change. */
export type ShownObservable<T = unknown> = JournalObservable<T> & PresentReading & { readonly semanticFamily: 'state' };

/** What the browser holds, no element of a page: `.holdsIn` reads it, a screen verb refuses it. */
export type BrowserReading<T = unknown> = ShownObservable<T> & { readonly heldByTheBrowser: true };

/** What a page journal caught during the act, even gone since: read by `.appears`, never `.holdsIn`. */
export type CaughtObservable<T = unknown> = JournalObservable<T> & { readonly semanticFamily: 'shown' };

/** A toaster on a page: its journal, and `visible` — what it shows at this instant. */
export type ToasterObservable<T = unknown> = CaughtObservable<T> & { readonly visible: ShownObservable<T> };

/** The fact a selector reads from each element. */
export type DataOf<S> = S extends Selector<infer T> ? T : unknown;

/** Navigation facts, not DOM queries: hence `Browser.route`, never `UI.components.route`. */
export const Browser = {
  /**
   * The current route, read as a snapshot after the When: a redirection becomes a shown effect.
   *
   * ```ts
   * Then.Fact('the user is redirected to {route:string}').holdsIn(Browser.route, within('5s'),
   *   (rows, { route }) => rows.should.contain({ route }));
   * ```
   */
  get route(): BrowserReading<{ readonly route: string }> {
    return browserDriver().route() as unknown as BrowserReading<{ readonly route: string }>;
  },

  /**
   * `localStorage`, one `{ key, value }` row per entry:
   *
   * ```ts
   * Then.Fact('the theme preference is persisted as {theme:string}').holdsIn(Browser.localStorage,
   *   (rows, { theme }) => rows.should.contain({ key: 'pref.theme', value: theme }));
   * ```
   */
  get localStorage(): BrowserReading<{ readonly key: string; readonly value: string }> {
    return browserDriver().localStorage() as unknown as BrowserReading<{ readonly key: string; readonly value: string }>;
  },

  /**
   * `sessionStorage`, what the tab keeps until it closes, one `{ key, value }` row per entry:
   *
   * ```ts
   * Then.Fact('the checkout resumes at {step:string}').holdsIn(Browser.sessionStorage,
   *   (rows, { step }) => rows.should.contain({ key: 'checkout.step', value: step }));
   * ```
   */
  get sessionStorage(): BrowserReading<{ readonly key: string; readonly value: string }> {
    return browserDriver().sessionStorage() as unknown as BrowserReading<{ readonly key: string; readonly value: string }>;
  },

  /**
   * Cookies, one `{ name, value }` row per cookie:
   *
   * ```ts
   * Then.Fact('the member has a session').holdsIn(Browser.cookies,
   *   (rows) => rows.should.contain({ name: 'auth' }));
   * ```
   */
  get cookies(): BrowserReading<{ readonly name: string; readonly value: string }> {
    return browserDriver().cookies() as unknown as BrowserReading<{ readonly name: string; readonly value: string }>;
  },
};

function serializeSelect(
  select: Selector['select'],
): { select: string; selectKind: Adapters.DomProjection['selectKind']; locator?: Locator } {
  if (typeof select === 'string') return { select, selectKind: 'css' };
  // A plain CSS locator is CSS: the journal observer, installed in the page, only speaks CSS.
  if (select.kind === 'css' && select.within === undefined) return { select: select.value, selectKind: 'css' };
  return { select: '', selectKind: 'locator', locator: select };
}

function serializeCapture(capture: Selector['capture']): boolean | string {
  return capture ?? false;
}

function projectionOf(subject: string, selector: Selector): Adapters.DomProjection {
  return {
    subject,
    ...serializeSelect(selector.select),
    ...(selector.items === undefined ? {} : { items: selector.items }),
    data: String(selector.data),
    ...(selector.shownWhen === undefined ? {} : { shownWhen: String(selector.shownWhen) }),
    mode: modeOf(selector),
    capture: serializeCapture(selector.capture),
    description: selector.description,
  };
}

/** The handle a page gives on an element: what it reads, typed by its kind, so that a gesture or a refusal takes it. */
type HandleOf<E> = E extends { readonly read: 'journal' }
  ? CaughtObservable<DataOf<E>>
  : E extends { readonly kind: Kind.TOASTER }
    ? ToasterObservable<DataOf<E>>
    : ShownObservable<DataOf<E>> &
        ElementHandle<E extends { readonly kind: infer K extends Kind } ? K : Kind> &
        (E extends { readonly rows: RowsDeclaration<infer F, infer A> } ? ListRows<F, A> : unknown) &
        (E extends ManyChoices ? ManyChoices : unknown);

export type DeclaredOnPage = Selector | Locator;

export type Page<E extends Record<string, DeclaredOnPage>> = AnyPage & {
  readonly [K in keyof E]: E[K] extends Selector ? HandleOf<E[K]> : E[K];
};

// Attached to the page rather than a global registry: a page is known because it is listed in
// `initSemantics({ pages })`, never as a side effect of its import.
const journalsByPage = new WeakMap<AnyPage, readonly Adapters.DomProjection[]>();

/** A journal also read as what it shows now: the same projection, taken as a snapshot, named `visible`. */
function withVisible<O>(journal: O, projection: Adapters.DomProjection): O {
  if (typeof journal === 'object' && journal !== null) {
    Object.defineProperty(journal, 'visible', {
      configurable: true,
      get: () => browserDriver().state({ ...projection, mode: 'state' }),
    });
  }
  return journal;
}

/** The projection that reads an element now, outside any page subject — what a gesture checks before acting. */
export function probeOf(element: Selector): Adapters.DomProjection {
  return projectionOf(`probe:${element.kind}`, { ...element, read: 'state', capture: false });
}

function prefixOf(route: string): string {
  return route === '*' ? 'layout' : route;
}

// Unlike a journal, a state needs nothing installed at opening: the driver runs its projection at each look.
function stateHandle(selector: Selector, projection: Adapters.DomProjection, key: string): object {
  const build = (): object => {
    const state = withRows(withElement(browserDriver().state(projection), selector), selector.select as Locator, selector.rows, projection, selector.description ?? key);
    return selector.kind === Kind.TOASTER ? withVisible(state, projection) : state;
  };
  return optionalBrowserDriver() === undefined ? deferredHandle(selector, build) : build();
}

function buildPage(attributes: PageAttributes, elements: Record<string, DeclaredOnPage>): AnyPage {
  const { route, description } = attributes;
  const page: Record<string | symbol, unknown> = {};
  Object.defineProperty(page, PAGE_ATTRIBUTES, { value: attributes });
  const journals: Adapters.DomProjection[] = [];

  for (const [key, selector] of Object.entries(elements)) {
    if (!isSelector(selector)) {
      noteTarget(selector);
      Object.defineProperty(page, key, { value: selector, enumerable: true });
      continue;
    }
    const subject = `${prefixOf(route)}::${key}`;
    const projection = projectionOf(subject, { ...selector, description: selector.description ?? key });

    if (modeOf(selector) === 'journal') {
      journals.push(projection);
      Object.defineProperty(page, key, {
        enumerable: true,
        get: () => withVisible(browserDriver().journal(listedSubject(subject, description, key)), projection),
      });
    } else {
      Object.defineProperty(page, key, { enumerable: true, get: () => stateHandle(selector, projection, key) });
    }
  }

  const built = page as unknown as AnyPage;
  journalsByPage.set(built, journals);
  return built;
}

/**
 * Everything a page is declared with: `UI.page` and `UI.layout`, the components an element is (`UI.components.button`)
 * and the locators it is found by (`UI.by.css`). `UI.layout` declares the application chrome (toaster, nav), bound to
 * no route (`route: '*'`).
 */
export const UI = {
  /**
   * A screen reached by a route, with the elements a scenario acts on or reads.
   *
   * ```ts
   * const CartPage = UI.page({ route: '/cart', scope: UI.by.testId('cart'), description: 'Cart', access: 'public',
   *   elements: { order: UI.components.button('Order') } });
   * ```
   */
  page<E extends Record<string, DeclaredOnPage>, R extends string = string>(
    definition: {
      route: R;
      scope: PageScope;
      description: string;
      elements: E;
    } & PageAccessDefinition,
  ): Page<E> & RoutedPage<R> {
    const route = withWrittenRoute(definition).route;
    const named = `"${definition.description}" (${route})`;
    const scope = declaredScopeOf(definition.scope, { kind: 'page', named });
    const access = declaredAccessOf(definition);
    const attributes: PageAttributes = { route, description: definition.description, scope, role: definition.role ?? PageRole.CONTENT, ...(access === undefined ? {} : { access }) };
    return buildPage(attributes, definition.elements) as unknown as Page<E> & RoutedPage<R>;
  },
  /** What surrounds the pages, such as the menu or the toasts. It has no route, unlike `page`. */
  layout<E extends Record<string, DeclaredOnPage>>(definition: {
    description: string;
    scope: PageScope;
    elements: E;
  }): Page<E> {
    const named = `"${definition.description}"`;
    const scope = declaredScopeOf(definition.scope, { kind: 'layout', named });
    const attributes: PageAttributes = { route: LAYOUT_ROUTE, description: definition.description, scope, role: PageRole.CONTENT };
    return buildPage(attributes, definition.elements) as unknown as Page<E>;
  },
  /** The scope of a page that takes the whole screen, a sign-in shown without the layout: said on purpose, never `body`. */
  wholeScreen: WHOLE_SCREEN,
  /** What an element is: one factory per interface pattern. */
  components: Dom as typeof Dom,
  /** How an element is found. */
  by: By as typeof By,
};

// Replaced at each `initSemantics({ pages })` call, so that it stays idempotent like `defineSystems`.
let pendingJournals: readonly Adapters.DomProjection[] = [];

/** Whether `initSemantics({ pages })` was called: before it, nothing is known to be missing. */
let pagesListed = false;

/**
 * A journal records only from the moment its observer is installed, and only listed pages have
 * theirs installed: read on an unlisted page, it would answer « nothing happened », whatever did.
 */
function listedSubject(subject: string, description: string, key: string): string {
  if (pagesListed && !pendingJournals.some((projection) => projection.subject === subject)) {
    throw new Error(
      `The page "${description}" is not listed in initSemantics({ pages }): its journals are never installed, ` +
        `so "${key}" would see nothing happen. Add it to pages, as \`semantic-cucumber generate page\` does.`,
    );
  }
  return subject;
}

/** Only collects the journals and the scopes: the driver may not be plugged in yet at `initSemantics` time. */
export function usePages(pages: readonly AnyPage[]): void {
  noteScopes(listedScopesOf(pages));
  pendingJournals = pages.flatMap((page) => [...(journalsByPage.get(page) ?? [])]);
  pagesListed = true;
}

/**
 * Installs the listed pages' observers and opens the browser, so that listing pages is enough. Without any page, a `front()` browser still opens — a freshly
 * plugged suite already navigates. Pages without a Browser driver throw rather than stay silent.
 */
export async function registerDeclaredPages(): Promise<void> {
  const driver = pendingJournals.length === 0 ? optionalBrowserDriver() : browserDriver();
  if (driver === undefined) return;
  for (const journal of pendingJournals) driver.register(journal);
  // The page the browser opens on is captured at its opening, and the first image of a scenario takes its inventory.
  noteDeclaredSelectors(replayCapture());
  // Observers must be installed before the first When: a toast auto-dismissed before a late opening would be missed.
  await driver.watch();
}

/** @internal — tests need to start from nothing. */
export function forgetDeclaredPages(): void {
  pendingJournals = [];
  pagesListed = false;
}
