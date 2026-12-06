import { locatorIdentity } from '../../../../facts/project/locator-identity';
import { declaresAction, designatesPrecisely, isParentRoute, LAYOUT_ROUTE, seenAction, type Declaration, type SeenElement } from './page-declarations';

export const DECLARED = 'declared:';

export function declaredIdentity(declaration: Declaration): string {
  return `${DECLARED}${declaration.route}|${locatorIdentity(declaration.locator)}`;
}

interface Screen<Element extends SeenElement> {
  readonly page: string;
  readonly elements: readonly Element[];
}

/**
 * The declarations that tell for sure which elements are which action: a precise one, and the choices of a group whose
 * container the run confirmed.
 */
export function sureDeclarations<Element extends SeenElement>(
  declarations: readonly Declaration[],
  screens: readonly Screen<Element>[],
  placeInRow: (page: string, element: Element) => string | undefined,
) {
  const identifying = declarations.filter((declaration) => declaration.choice !== true && declaration.reading !== true && designatesPrecisely(declaration.locator));
  const choices = declarations.filter((declaration) => declaration.choice === true);
  const ambiguous = ambiguousOnTheirPage(identifying, screens, placeInRow);
  const candidates = new Map<string, Declaration[]>();
  const candidatesFor = (route: string, among: readonly Declaration[], kind: string): Declaration[] => {
    const key = `${kind}|${route}`;
    const known = candidates.get(key) ?? candidatesOn(route, among);
    candidates.set(key, known);
    return known;
  };

  const identifyingOf = (route: string, element: Element): Declaration | undefined => {
    const seen = seenAction(element);
    return candidatesFor(route, identifying, 'identifying').find(
      (declaration) => !ambiguous.has(declarationKey(declaration)) && declaresAction(declaration.locator, seen),
    );
  };

  const isConfirmedChoice = (route: string, element: SeenElement): boolean => {
    const seen = seenAction(element);
    return candidatesFor(route, choices, 'choice').some((declaration) => declaresAction(declaration.locator, seen));
  };

  return { identifyingOf, isConfirmedChoice };
}

function declarationKey(declaration: Declaration): string {
  return `${declaration.route}|${locatorIdentity(declaration.locator)}`;
}

// A declaration finding several elements on one screen it holds on, outside the copies of one place in the rows of a
// list, does not tell them apart. Judged once for every screen, so that an element keeps one identity whatever else a
// screen shows beside it.
function ambiguousOnTheirPage<Element extends SeenElement>(
  identifying: readonly Declaration[],
  screens: readonly Screen<Element>[],
  placeInRow: (page: string, element: Element) => string | undefined,
): Set<string> {
  const ambiguous = new Set<string>();
  for (const { page, elements } of screens) {
    const seen = elements.map((element) => ({ element, action: seenAction(element) }));
    for (const declaration of identifying.filter((candidate) => holdsOn(candidate, page))) {
      const designated = seen.filter(({ action }) => declaresAction(declaration.locator, action)).map(({ element }) => element);
      if (!oneActionOnScreen(designated, (element) => placeInRow(page, element))) ambiguous.add(declarationKey(declaration));
    }
  }
  return ambiguous;
}

function holdsOn(declaration: Declaration, page: string): boolean {
  return declaration.route === LAYOUT_ROUTE || declaration.route === page || isParentRoute(declaration.route, page);
}

function oneActionOnScreen<Element>(designated: readonly Element[], placeInRow: (element: Element) => string | undefined): boolean {
  if (designated.length <= 1) return true;
  const place = placeInRow(designated[0]!);
  return place !== undefined && designated.every((element) => placeInRow(element) === place);
}

// An action takes its identity from the page that owns it, then from the pages of its parent routes, then from the
// layout, never from the page of the screen it was seen on: a page declaring an action of the layout or of a parent
// page would split it screen by screen. Among them, one looked up inside a container first: a row's button and a
// page's button may share their role and name.
function candidatesOn(route: string, declarations: readonly Declaration[]): Declaration[] {
  const owner = (declaration: Declaration): number =>
    route === LAYOUT_ROUTE ? (declaration.route === LAYOUT_ROUTE ? 0 : -1) : declaration.route === route ? 0 : isParentRoute(declaration.route, route) ? 1 : declaration.route === LAYOUT_ROUTE ? 2 : -1;
  const rank = (declaration: Declaration): number => owner(declaration) * 2 + (declaration.locator.within === undefined ? 1 : 0);
  return declarations
    .filter((declaration) => owner(declaration) >= 0)
    .map((declaration) => ({ declaration, rank: rank(declaration) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ declaration }) => declaration);
}
