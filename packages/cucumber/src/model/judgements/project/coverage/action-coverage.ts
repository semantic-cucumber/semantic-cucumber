
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { locatorIdentity, withoutChosenRow } from '../../../facts/project/locator-identity';
import { declarationOf, declarationsOf, LAYOUT_ROUTE, type Declaration, type DeclaredElement } from './declarations/page-declarations';
import { actionIdentity, actionPlacement, NUMBERED, type CountedElement } from './placement/action-placement';
import { neverShownOf, type MeasuredScreen } from './never-shown';
import { scopesNotFoundOf, type ScopeNotFound } from './scopes-not-found';
import { routeMatches, routeOfUrl, type ElementShot, type PageCapture } from '../../../facts/project/pages';
import { percentOf } from './percent';
import { contentPagesOf, useCasesByPage, type UseCaseFrame, type UseCaseRun } from './page-use-cases';
import { activatesByKey } from './keyboard-activation';
import { nameOfNumbered, PAGINATION } from './numbered-names';
import { rankToStrengthen } from './pages-to-strengthen';
import { DECLARED } from './declarations/declared-identity';

/**
 * The action coverage of a front: per page, the actions a user could do on
 * screen, and those a test did. Read from the inventory each replay frame carries — what the run saw,
 * not what the corpus declared.
 */

export { actionIdentity, LAYOUT_ROUTE, type DeclaredElement };
export { rankToStrengthen, weakPagesOf } from './pages-to-strengthen';

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface InventoriedElement {
  readonly role: string;
  readonly name: string;
  readonly container?: string;
  readonly structure?: string;
  readonly choiceOf?: string;
  readonly chain?: string;
  readonly rows?: readonly number[];
  readonly cells?: readonly number[];
  readonly entry?: true;
  readonly disabled?: true;
  readonly testId?: string;
  readonly acted?: true;
  readonly nodeId?: number;
  readonly box?: Box;
  readonly inside?: readonly string[];
  readonly selectedBy?: readonly string[];
  readonly scopes?: Readonly<Record<string, number>>;
  readonly overlay?: Adapters.ReplayOverlay;
}

interface CoverageFrame extends Pick<UseCaseFrame, 'url' | 'moment' | 'step' | 'useCase'> {
  readonly viewport?: { readonly width: number; readonly height: number };
  readonly gesture?: { readonly verb: string; readonly value?: string; readonly target?: { readonly nodeId?: number; readonly box?: Box }; readonly targetLocator?: Adapters.SerializedLocator };
  readonly interactives?: readonly InventoriedElement[];
  readonly screen?: Adapters.ReplayScreenFacts;
}

export interface CoverageRun extends Pick<UseCaseRun, 'passed' | 'gherkin'> {
  readonly key: string;
  readonly frames: readonly CoverageFrame[];
}

/** A page as the coverage needs it: where it is, where it is shown, and the locators its declarations designate. */
export interface CoveragePage {
  readonly kind: 'page' | 'layout';
  readonly route?: string;
  readonly role?: string;
  /** Where it is shown, as the run recorded it; none for a page the run did not list. */
  readonly scope?: { readonly roots: readonly string[] } | { readonly wholeScreen: true };
  readonly targets: readonly { readonly key?: string; readonly serialized?: Adapters.SerializedLocator }[];
  readonly regions: readonly {
    readonly key?: string;
    readonly serialized?: Adapters.SerializedLocator;
    readonly confirm?: Adapters.SerializedLocator;
    readonly dismiss?: Adapters.SerializedLocator;
    readonly choiceRole?: string;
    readonly kind?: string;
  }[];
}

/** One action of a page: an element, or every copy of it in repeated rows. */
export interface PageAction {
  readonly role: string;
  /** The accessible name; for copies, the first one seen. */
  readonly name: string;
  readonly container?: string;
  /** The most copies seen at once on one screen — 1 for a single element. */
  readonly copies: number;
  /** Where it stands in the page, whatever its data, the block of its row included: the report stacks the labels seen at one place. */
  readonly structure?: string;
  readonly touched: boolean;
  /** The scenarios whose gestures touched it. */
  readonly scenarios: readonly string[];
  /** The use cases of the screen whose gestures touched it: none when only gestures outside one did. */
  readonly useCases: readonly string[];
  /** Whether a page declaration designates it by what its locator says plainly (role, test id, label, text, CSS). */
  readonly declared: boolean;
  /** The page element that designates it — the same element seen twice, declared and on screen. */
  readonly declaredAs?: DeclaredElement;
  /** A frame where it is on screen. */
  readonly shot?: ElementShot;
  /** Its nodes on the page's own capture, where the report frames it — absent when that screen does not show it. */
  readonly onCapture?: readonly number[];
}

/** An action seen disabled on every screen; its place and a frame showing it tell apart two of them without a name. */
export type NeverEnabledAction = Pick<PageAction, 'role' | 'name' | 'container' | 'structure' | 'shot'> & { readonly route: string };

export interface PageActionCoverage {
  /** The page route, `*` for the layout. */
  readonly route: string;
  /** The actions possible on the page, untouched first. */
  readonly actions: readonly PageAction[];
  /** The use cases of the screen that crossed the page. */
  readonly useCases: readonly string[];
  readonly touched: number;
  readonly total: number;
  readonly percent: number;
  // Apart: a declaration says for sure which elements an action is, the others are grouped by the library.
  readonly declared: ActionCount;
  readonly undeclared: ActionCount;
}

export interface ActionCount {
  readonly touched: number;
  readonly total: number;
}

export interface ActionCoverage {
  readonly pages: readonly PageActionCoverage[];
  /** The routes whose actions tests leave aside, weakest first. */
  readonly toStrengthen: readonly string[];
  /** Declared actions seen disabled and never enabled, where the declaration designates them surely: their activation is tested nowhere. */
  readonly neverEnabled: readonly NeverEnabledAction[];
  /** Scenarios whose run left an inventory — the only ones the coverage measures. */
  readonly measuredScenarios: number;
  /** Scenarios run without one: without a Parcours, a page would look untested only for being unmeasured. */
  readonly unmeasuredScenarios: number;
  /** Gestures whose target is no inventoried element: what the inventory misses, counted rather than hidden. */
  readonly untracedGestures: number;
  /** By the screen they were seen on, the actions outside every scope and in no overlay declared: no page's, counted apart. */
  readonly outsideScopes: readonly PageActionCoverage[];
  /** Actions seen disabled and never enabled that no declaration designates surely: told on their own, in no alert and no count. */
  readonly seenOnlyDisabled: readonly NeverEnabledAction[];
  /** The buttons, links and fields a page declares by their name that none of its measured screens showed. */
  readonly neverShown: readonly DeclaredElement[];
  /** The scopes written for an element no screen of their page held: nothing counts for them. */
  readonly scopesNotFound: readonly ScopeNotFound[];
  /** By page, the most actions one of its screens showed in shadow roots, which the inventory does not list. */
  readonly inShadow: readonly { readonly route: string; readonly count: number }[];
}

// A hover only reveals and a focus given only prepares a key press: neither performs the action it lands on. A key press touches by its key (keyboard-activation).
const TOUCHING_VERBS = ['click', 'fill', 'select', 'check', 'uncheck', 'clear', 'dragTo'];
// A drag source is often a plain card, no action element: missing from the inventory, it is no miss.
const TRACED_VERBS = ['click', 'fill', 'select', 'check', 'uncheck', 'clear'];

interface Tally {
  role: string;
  name: string;
  container?: string;
  structure?: string;
  names: Set<string>;
  testIds: Set<string>;
  copies: number;
  enabled: boolean;
  touchedBy: Set<string>;
  touchedIn: Set<string>;
  /** The pages it was seen on. */
  seenOn: Set<string>;
  /** The declared containers the browser saw it in; none when the run looked for none. */
  inside?: Set<string>;
  /** The targets declared by CSS the browser saw select it; none when the run looked for none. */
  selectedBy?: Set<string>;
  /** The locators the tests' gestures reached it by: a declared CSS or function locator is recognised through them. */
  actedThrough: Set<string>;
  /** The declaration that designates it surely and gives it its identity. */
  identifiedBy?: Declaration;
  /** Whether a declaration designates it surely: a precise one, or the choices of a group the run confirmed. */
  surelyDeclared: boolean;
  shot?: ElementShot;
  shotOnScreen: boolean;
}

/** The actions each page showed, the ones tests touched, and the pages to strengthen. */
export function buildActionCoverage(
  pages: readonly CoveragePage[],
  runs: readonly CoverageRun[],
  captures: ReadonlyMap<string, PageCapture> = new Map(),
): ActionCoverage {
  const routes = pages.flatMap((page) => (page.kind === 'page' && page.route !== undefined ? [page.route] : []));
  const pageOf = (url: string): string | undefined => {
    const route = routeOfUrl(url, routes);
    return routes.includes(route) ? route : undefined;
  };
  const { screenOf, countedOn, whereInPage, isConfirmedChoice } = actionPlacement(runs, routes, pages);
  const measuredScreens: MeasuredScreen[] = [];
  const byPage = new Map<string, Map<string, Tally>>();
  const outsideByScreen = new Map<string, Map<string, Tally>>();
  const useCases = useCasesByPage(runs, contentPagesOf(pages), pageOf);
  let untracedGestures = 0;
  let measuredScenarios = 0;

  for (const run of runs) {
    let measured = false;
    run.frames.forEach((frame, index) => {
      if (frame.interactives === undefined) return;
      measured = true;
      const verb = frame.gesture?.verb ?? '';
      const touches = (element: InventoriedElement) => element.acted === true && (TOUCHING_VERBS.includes(verb) || (verb === 'press' && activatesByKey(frame.gesture?.value ?? '', element.role)));
      if (TRACED_VERBS.includes(verb) && !frame.interactives.some((element) => element.acted === true)) untracedGestures += 1;
      const { page, elements } = screenOf(frame.url, frame.interactives);
      measuredScreens.push({ page, own: routeMatches(page, new URL(frame.url, 'http://screen').pathname), elements: frame.interactives, ...frame.screen });
      const counted = countedOn(page, elements);
      const copies = copiesOnScreen(counted);
      for (const element of elements) {
        const { route, identity, identifiedBy } = counted.get(element)!;
        const tallies = talliesAt(route === undefined ? outsideByScreen : byPage, route ?? page);
        const tally = tallies.get(identity) ?? newTally(element, whereInPage(page, element));
        tallies.set(identity, tally);
        noteSeen(tally, element);
        tally.copies = Math.max(tally.copies, copies.get(`${route ?? ''}|${identity}`) ?? 1);
        if (identifiedBy !== undefined) tally.identifiedBy = identifiedBy;
        if (identifiedBy !== undefined || (route !== undefined && isConfirmedChoice(route, element))) tally.surelyDeclared = true;
        tally.seenOn.add(page);
        if (touches(element)) noteTouch(tally, run.key, frame);
        keepShot(tally, element, run.key, index, frame);
      }
    });
    if (measured) measuredScenarios += 1;
  }

  const declared = pages.flatMap(declarationsOf);
  const coverage = [...byPage.entries()].map(([route, tallies]) =>
    pageCoverage(route, tallies, declared, onCaptureOf(route, captures, runs, (elements) => countedOn(route, elements)), [...(useCases.get(route) ?? [])]),
  );
  return {
    pages: coverage.sort((a, b) => a.route.localeCompare(b.route)),
    toStrengthen: rankToStrengthen(coverage),
    neverEnabled: disabledEverywhereOf(byPage, true),
    measuredScenarios,
    unmeasuredScenarios: runs.length - measuredScenarios,
    untracedGestures,
    outsideScopes: [...outsideByScreen.entries()].map(([screen, tallies]) => pageCoverage(screen, tallies, declared, new Map(), [])).sort((a, b) => a.route.localeCompare(b.route)),
    seenOnlyDisabled: disabledEverywhereOf(byPage, false),
    neverShown: neverShownOf(pages, measuredScreens),
    scopesNotFound: scopesNotFoundOf(pages, measuredScreens),
    inShadow: inShadowByPage(measuredScreens),
  };
}

// The same button seen on the next screen is no other: the most one screen showed, never their sum.
function inShadowByPage(screens: readonly MeasuredScreen[]): { route: string; count: number }[] {
  const most = new Map<string, number>();
  for (const screen of screens) if ((screen.inShadow ?? 0) > 0) most.set(screen.page, Math.max(most.get(screen.page) ?? 0, screen.inShadow!));
  return [...most.entries()].map(([route, count]) => ({ route, count })).sort((a, b) => a.route.localeCompare(b.route));
}

function talliesAt(byRoute: Map<string, Map<string, Tally>>, route: string): Map<string, Tally> {
  const tallies = byRoute.get(route) ?? new Map<string, Tally>();
  byRoute.set(route, tallies);
  return tallies;
}

// Only a declaration that designates it surely makes an alert of an action seen only disabled: the others are told on their own.
function disabledEverywhereOf(byPage: ReadonlyMap<string, ReadonlyMap<string, Tally>>, surelyDeclared: boolean): NeverEnabledAction[] {
  return [...byPage.entries()].flatMap(([route, tallies]) =>
    [...tallies.entries()]
      .filter(([, tally]) => !tally.enabled && tally.surelyDeclared === surelyDeclared)
      .map(([identity, tally]) => ({
        route,
        role: tally.role,
        name: shownName(identity, tally),
        ...(tally.container !== undefined ? { container: tally.container } : {}),
        ...(tally.structure !== undefined ? { structure: tally.structure } : {}),
        ...(tally.shot !== undefined ? { shot: tally.shot } : {}),
      })),
  );
}

function copiesOnScreen(counted: ReadonlyMap<InventoriedElement, CountedElement>): Map<string, number> {
  const copies = new Map<string, number>();
  for (const { route, identity } of counted.values()) {
    const key = `${route ?? ''}|${identity}`;
    copies.set(key, (copies.get(key) ?? 0) + 1);
  }
  return copies;
}

function noteSeen(tally: Tally, element: InventoriedElement): void {
  tally.names.add(element.name);
  if (element.testId !== undefined) tally.testIds.add(element.testId);
  if (element.inside !== undefined) tally.inside = new Set([...(tally.inside ?? []), ...element.inside]);
  if (element.selectedBy !== undefined) tally.selectedBy = new Set([...(tally.selectedBy ?? []), ...element.selectedBy]);
  if (element.disabled !== true) tally.enabled = true;
}

function noteTouch(tally: Tally, scenario: string, frame: CoverageFrame): void {
  tally.touchedBy.add(scenario);
  if (frame.useCase !== undefined) tally.touchedIn.add(frame.useCase);
  if (frame.gesture?.targetLocator !== undefined) tally.actedThrough.add(locatorIdentity(withoutChosenRow(frame.gesture.targetLocator)));
}

// Sorted, the name an action merged from several names shows does not depend on the order the runs came in.
function shownName(identity: string, tally: Tally): string {
  if (identity.startsWith(DECLARED)) return [...tally.names].sort()[0] ?? tally.name;
  const numbered = identity.startsWith(NUMBERED) || identity.includes(`|choices:${PAGINATION}`);
  return numbered && tally.names.size > 1 ? nameOfNumbered([...tally.names].sort()) : tally.name;
}

function newTally(element: InventoriedElement, standing: string | undefined): Tally {
  return {
    role: element.role,
    name: element.name,
    ...(element.container !== undefined ? { container: element.container } : {}),
    ...(standing !== undefined ? { structure: standing } : {}),
    names: new Set(),
    testIds: new Set(),
    copies: 1,
    enabled: false,
    touchedBy: new Set(),
    touchedIn: new Set(),
    seenOn: new Set(),
    actedThrough: new Set(),
    surelyDeclared: false,
    shotOnScreen: false,
  };
}

// A frame showing the element in the viewport is preferred; the first one is kept only when none does.
function keepShot(tally: Tally, element: InventoriedElement, scenario: string, frame: number, captured: CoverageFrame): void {
  if (element.box === undefined) return;
  const box = element.box;
  const viewport = captured.viewport;
  const onScreen = viewport === undefined || (box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height);
  if (tally.shot !== undefined && (tally.shotOnScreen || !onScreen)) return;
  tally.shot = { scenario, frame, box, ...(element.nodeId !== undefined ? { nodeIds: [element.nodeId] } : {}) };
  tally.shotOnScreen = onScreen;
}

/** The nodes of each action on the page's own capture, by identity. */
function onCaptureOf(
  route: string,
  captures: ReadonlyMap<string, PageCapture>,
  runs: readonly CoverageRun[],
  countedOf: (elements: readonly InventoriedElement[]) => ReadonlyMap<InventoriedElement, CountedElement>,
): Map<string, number[]> {
  const nodes = new Map<string, number[]>();
  const capture = captures.get(route);
  const frame = capture === undefined ? undefined : runs.find((run) => run.key === capture.scenario)?.frames[capture.frame];
  const counted = countedOf(frame?.interactives ?? []);
  for (const [element, { route: counting, identity }] of counted) {
    if (element.nodeId === undefined || counting !== route) continue;
    nodes.set(identity, [...(nodes.get(identity) ?? []), element.nodeId]);
  }
  return nodes;
}

// The declaration a gesture went through names the action, as it would without an identity, unless it is a region the
// page reads: a click on a banner is no action of the banner. Otherwise the one that gave the action its identity does,
// rather than another one its role and name only resemble.
function declarationOfTally(route: string, tally: Tally, declared: readonly Declaration[]): { readonly declared: boolean; readonly declaredAs?: DeclaredElement } {
  if (tally.identifiedBy === undefined) return declarationOf(route, tally, declared);
  const acting = declared.filter((declaration) => declaration.reading !== true);
  if (acting.some((declaration) => tally.actedThrough.has(locatorIdentity(declaration.locator)))) return declarationOf(route, tally, acting);
  const element = tally.identifiedBy.element;
  return { declared: true, ...(element !== undefined ? { declaredAs: element } : {}) };
}

function pageCoverage(
  route: string,
  tallies: ReadonlyMap<string, Tally>,
  declared: readonly Declaration[],
  onCapture: ReadonlyMap<string, number[]>,
  useCases: readonly string[],
): PageActionCoverage {
  // Disabled everywhere it was seen, an element offered no action: it counts only in the alert.
  const actions = [...tallies.entries()]
    .filter(([, tally]) => tally.enabled)
    .map(([identity, tally]): PageAction => {
      const nodes = onCapture.get(identity);
      return {
        role: tally.role,
        name: shownName(identity, tally),
        ...(tally.container !== undefined ? { container: tally.container } : {}),
        copies: tally.copies,
        ...(tally.structure !== undefined ? { structure: tally.structure } : {}),
        touched: tally.touchedBy.size > 0,
        scenarios: [...tally.touchedBy],
        useCases: [...tally.touchedIn],
        ...declarationOfTally(route, tally, declared),
        ...(tally.shot !== undefined ? { shot: tally.shot } : {}),
        ...(nodes !== undefined ? { onCapture: nodes } : {}),
      };
    })
    .sort((a, b) => Number(a.touched) - Number(b.touched) || a.role.localeCompare(b.role) || a.name.localeCompare(b.name));
  const touched = actions.filter((action) => action.touched).length;
  return {
    route,
    actions,
    useCases,
    touched,
    total: actions.length,
    percent: actions.length === 0 ? 100 : percentOf(touched, actions.length),
    declared: countOf(actions.filter((action) => action.declared)),
    undeclared: countOf(actions.filter((action) => !action.declared)),
  };
}

export function countsSum(counts: readonly ActionCount[]): ActionCount {
  return counts.reduce((sum, count) => ({ touched: sum.touched + count.touched, total: sum.total + count.total }), { touched: 0, total: 0 });
}

function countOf(actions: readonly PageAction[]): ActionCount {
  return { touched: actions.filter((action) => action.touched).length, total: actions.length };
}

