import { declarationsOf, LAYOUT_ROUTE, type Declaration } from '../declarations/page-declarations';
import { declaredIdentity, sureDeclarations } from '../declarations/declared-identity';
import { numberedClasses, paginationsOfPages } from '../numbered-names';
import { rowPlaces } from './row-places';
import { scopeOwnerOf } from './scope-owner';
import { routeOfUrl } from '../../../../facts/project/pages';
import type { CoveragePage, CoverageRun, InventoriedElement } from '../action-coverage';

type Identified = Pick<InventoriedElement, 'role' | 'name' | 'container' | 'structure' | 'choiceOf'>;

/**
 * Where an element stands in the coverage: the same element on every screen. The copies of an action in the rows of
 * a list are one, found by their place in the row rather than their name, which holds data. The options of a list the
 * page tells apart are one too: the values of one choice, as many actions as data otherwise.
 */
export function actionIdentity(element: Identified, placeInRow: string | undefined): string {
  const place = placeInRow ?? unnamedPlace(element);
  const which = element.choiceOf !== undefined ? `choices:${element.choiceOf}` : place !== undefined ? `structure:${place}` : `name:${element.name}`;
  return `${element.role}|${element.container ?? ''}|${which}`;
}

// An empty name says nothing of the element: by it, every icon button of a page would be one action, touched as
// soon as one is. Its place tells it apart, and leaves together only the copies nothing on screen distinguishes.
function unnamedPlace(element: Identified): string | undefined {
  return element.name === '' ? element.structure : undefined;
}

/** A screen as the coverage counts it: its page, or its path when no page declares it, and the elements that count there. */
export interface CountedScreen {
  readonly page: string;
  readonly elements: readonly InventoriedElement[];
}

/** Where each element seen on a page counts: its identity, and the page or the layout it belongs to, if any. */
export function actionPlacement(runs: readonly CoverageRun[], routes: readonly string[], pages: readonly CoveragePage[]) {
  const declarations = pages.flatMap(declarationsOf);
  const ownerOf = ownersOf(pages);
  // Of a screen no page declares, only what the scope of the layout holds counts: the rest belongs to a page nobody declared, which is no reason to count it apart.
  const screenOf = (url: string, elements: readonly InventoriedElement[]): CountedScreen => {
    const page = routeOfUrl(url, routes);
    return { page, elements: routes.includes(page) ? elements : elements.filter((element) => ownerOf(page, element) === LAYOUT_ROUTE) };
  };
  const screens = runs.flatMap((run) => run.frames).map((frame) => screenOf(frame.url, frame.interactives ?? []));
  const grouping = groupingsByOwner(screens, ownerOf);
  const placeInRowOn = (page: string, element: InventoriedElement): string | undefined => grouping.placeInRow(ownerOf(page, element), element);
  const identityOn = (page: string, seen: InventoriedElement): string => {
    const owner = ownerOf(page, seen);
    const element = grouping.chosen(owner, seen);
    const placeInRow = grouping.placeInRow(owner, element);
    const numbered = placeInRow === undefined ? grouping.classOf(owner, element) : undefined;
    return numbered !== undefined ? `${NUMBERED}${numbered}` : actionIdentity(element, placeInRow);
  };
  const sure = sureDeclarations(declarations, screens, placeInRowOn);
  // The scope routes every action: only its count goes by the declaration that identifies it.
  const countedOn = (page: string, elements: readonly InventoriedElement[]): Map<InventoriedElement, CountedElement> =>
    new Map(
      elements.map((element) => {
        const owner = ownerOf(page, element);
        const route = owner.startsWith(OUTSIDE) ? undefined : owner;
        const identifiedBy = route === undefined ? undefined : sure.identifyingOf(route, element);
        const identity = identifiedBy === undefined ? identityOn(page, element) : declaredIdentity(identifiedBy);
        return [element, { route, identity, ...(identifiedBy !== undefined ? { identifiedBy } : {}) }];
      }),
    );
  const whereInPage = (page: string, element: InventoriedElement): string | undefined => placeInRowOn(page, element) ?? element.structure;
  return { screenOf, countedOn, whereInPage, isConfirmedChoice: sure.isConfirmedChoice };
}

const OUTSIDE = 'outside:';

// What stands outside every scope is grouped with what the same screen shows outside it, never with a page's own.
function ownersOf(pages: readonly CoveragePage[]): (page: string, element: InventoriedElement) => string {
  const known = new Map<string, WeakMap<InventoriedElement, string>>();
  return (page, element) => {
    const onPage = known.get(page) ?? new WeakMap<InventoriedElement, string>();
    known.set(page, onPage);
    const owner = onPage.get(element) ?? scopeOwnerOf(page, element, pages) ?? `${OUTSIDE}${page}`;
    onPage.set(element, owner);
    return owner;
  };
}

/**
 * The copies of an action, proven on the screens of the page or the layout that owns them, never across owners: what
 * another page shows together says nothing of this one.
 */
function groupingsByOwner(screens: readonly { readonly page: string; readonly elements: readonly InventoriedElement[] }[], ownerOf: (page: string, element: InventoriedElement) => string) {
  const owned = screens.flatMap(({ page, elements }) => {
    const byOwner = new Map<string, InventoriedElement[]>();
    for (const element of elements) {
      const owner = ownerOf(page, element);
      const ownElements = byOwner.get(owner) ?? [];
      ownElements.push(element);
      byOwner.set(owner, ownElements);
    }
    return [...byOwner.entries()].map(([owner, ownElements]) => ({ page: owner, elements: ownElements }));
  });
  const placeInRow = rowPlaces(owned);
  const paginationOf = paginationsOfPages(owned);
  const chosen = (owner: string, element: InventoriedElement): InventoriedElement => {
    const choiceOf = paginationOf(owner, element);
    return choiceOf === element.choiceOf ? element : { ...element, choiceOf };
  };
  const classes = new Map<string, (element: InventoriedElement) => string | undefined>();
  const classOf = (owner: string, element: InventoriedElement): string | undefined => {
    const known = classes.get(owner) ?? numberedClasses(owned.filter((screen) => screen.page === owner).map((screen) => screen.elements.map((seen) => chosen(owner, seen)).filter((seen) => placeInRow(owner, seen) === undefined)));
    classes.set(owner, known);
    return known(element);
  };
  return { chosen, placeInRow, classOf };
}

export interface CountedElement {
  /** None for an element outside every scope and in no overlay declared. */
  readonly route: string | undefined;
  readonly identity: string;
  readonly identifiedBy?: Declaration;
}

export const NUMBERED = 'numbered:';
