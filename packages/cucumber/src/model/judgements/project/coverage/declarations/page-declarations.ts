import type { Adapters } from '@semantic-cucumber/system/adapters';
import { locatorIdentity } from '../../../../facts/project/locator-identity';
import { plainCss } from '../../../../../vocabulary/plain-css';
import { LAYOUT_ROUTE } from '../../../../../vocabulary/page-scope';
import type { CoveragePage } from '../action-coverage';

/** An element as the inventory saw it on a screen. */
export interface SeenElement {
  readonly role: string;
  readonly name: string;
  readonly container?: string;
  readonly testId?: string;
  readonly inside?: readonly string[];
  readonly selectedBy?: readonly string[];
}

/** What the run saw of an action: what a declaration is compared to. */
interface DeclarationEvidence {
  readonly role: string;
  readonly container?: string;
  readonly names: ReadonlySet<string>;
  readonly testIds: ReadonlySet<string>;
  /** The locators the tests' gestures reached it by. */
  readonly actedThrough: ReadonlySet<string>;
  /** The pages it was seen on. */
  readonly seenOn: ReadonlySet<string>;
  readonly inside?: ReadonlySet<string>;
  readonly selectedBy?: ReadonlySet<string>;
}

export { LAYOUT_ROUTE };

/** A region or target of a page, by its page route (`*` for the layout) and its key. */
export interface DeclaredElement {
  readonly route: string;
  readonly key: string;
}

/** A locator a page declares, and the element it is — none for a dialog's own confirm or dismiss button. */
export interface Declaration {
  /** The page that declares it, `*` for the layout. */
  readonly route: string;
  readonly locator: Adapters.SerializedLocator;
  readonly element?: DeclaredElement;
  /** A choice of a tab bar, a menu or a radio group: it names no element of its own. */
  readonly choice?: true;
  /** A region the page reads (a list, a section, a dialog): what it finds is no action of its own. */
  readonly reading?: true;
}

/** The kinds of region a page reads rather than acts on. */
export const READ_KINDS: readonly string[] = ['TOASTER', 'DIALOG', 'LIST', 'TABLE', 'ALERT', 'TOOLTIP', 'SECTION', 'ELEMENT'];

/**
 * What a page declares: its targets and regions, the confirm and dismiss buttons its dialogs name, and the choices of
 * its tab bars and menus. A button or a choice is declared without being an element: each tab keeps its own card.
 */
export function declarationsOf(page: CoveragePage): Declaration[] {
  const route = page.kind === 'layout' ? LAYOUT_ROUTE : (page.route ?? LAYOUT_ROUTE);
  const read = (kind: string | undefined): boolean => kind !== undefined && READ_KINDS.includes(kind);
  const own = [...page.targets.map((target) => ({ ...target, reading: false })), ...page.regions.map((region) => ({ ...region, reading: read(region.kind) }))].flatMap(
    (element): Declaration[] =>
      element.serialized === undefined
        ? []
        : [
            {
              route,
              locator: element.serialized,
              ...(element.key !== undefined ? { element: { route, key: element.key } } : {}),
              ...(element.reading ? { reading: true as const } : {}),
            },
          ],
  );
  const lookedUpInRegions = page.regions.flatMap((region) => {
    const within = region.serialized;
    if (within === undefined) return [];
    const choice: Adapters.SerializedLocator | undefined = region.choiceRole === undefined ? undefined : { kind: 'role', role: region.choiceRole };
    const buttons = [region.confirm, region.dismiss].flatMap((action): Declaration[] => (action === undefined ? [] : [{ route, locator: { ...action, within } }]));
    return choice === undefined ? buttons : [...buttons, { route, locator: { ...choice, within }, choice: true as const }];
  });
  return [...own, ...lookedUpInRegions];
}

type DesignatedAction = Pick<DeclarationEvidence, 'role' | 'container' | 'names' | 'testIds' | 'inside' | 'selectedBy'>;

/**
 * Whether a declared locator designates the action. What a locator says plainly is compared to the inventory, a CSS
 * selector to what the browser said it selects; a function would need the page to be resolved.
 */
export function declaresAction(locator: Adapters.SerializedLocator, action: DesignatedAction): boolean {
  // Looked up inside a named container (a dialog's own button), it designates only the one acting there.
  const within = locator.within;
  if (within?.kind === 'role' && within.name !== undefined && action.container !== namedContainer(within.role, within.name)) return false;
  // A container only the page can tell: the browser said which elements stand in it; a run that did not look says nothing.
  const selector = within === undefined ? undefined : plainCss(within);
  if (selector !== undefined && action.inside !== undefined && !action.inside.has(selector)) return false;
  // A choice of a bar names no element: held only by a container the run can tell, or it would claim any link.
  if (within !== undefined && locator.kind === 'role' && locator.name === undefined && !containerTold(within, selector, action.inside)) return false;
  const names = [...action.names];
  switch (locator.kind) {
    case 'role':
      return locator.role === action.role && (locator.name === undefined || names.some((name) => (locator.exact === false ? holdsPart(name, locator.name as string) : name === locator.name)));
    case 'testId':
      return action.testIds.has(locator.value);
    case 'label':
      return names.some((name) => (locator.exact === true ? name === locator.value : holdsPart(name, locator.value)));
    case 'text':
      return names.some((name) => holdsPart(name, locator.value));
    case 'css':
      return action.selectedBy?.has(locator.value) === true;
    default:
      return false;
  }
}

// A part found as the gestures find it, whatever its case.
function holdsPart(name: string, part: string): boolean {
  return name.toLowerCase().includes(part.toLowerCase());
}

/**
 * Whether a locator designates one element and no other by what it says: a test id, a role and its whole name, a whole
 * label, a CSS target. A part of a name or a label, a role alone, a text may find another element than the one meant.
 */
export function designatesPrecisely(locator: Adapters.SerializedLocator): boolean {
  switch (locator.kind) {
    case 'testId':
    case 'css':
      return true;
    case 'role':
      return locator.name !== undefined && locator.exact !== false;
    case 'label':
      return locator.exact === true;
    default:
      return false;
  }
}

/** One element seen on a screen, as a declaration is compared to it. */
export function seenAction(element: SeenElement): DesignatedAction {
  const { inside, selectedBy, ...shown } = element;
  return {
    ...shown,
    names: new Set([element.name]),
    testIds: new Set(element.testId === undefined ? [] : [element.testId]),
    ...(inside === undefined ? {} : { inside: new Set(inside) }),
    ...(selectedBy === undefined ? {} : { selectedBy: new Set(selectedBy) }),
  };
}

// The declaration a gesture went through wins over those its role and name only resemble, whatever page declares it: a
// row's button and a page's button can share both. Otherwise only the declarations of a page that shows the action
// count, a declaration of this very page first.
export function declarationOf(route: string, tally: DeclarationEvidence, declared: readonly Declaration[]): { readonly declared: boolean; readonly declaredAs?: DeclaredElement } {
  const actedThrough = declared.filter((declaration) => tally.actedThrough.has(locatorIdentity(declaration.locator)));
  const shown = declared.filter((declaration) => showsTheDeclaration(declaration.route, route, tally.seenOn));
  const matching = actedThrough.length > 0 ? actedThrough : shown.filter((declaration) => declaresAction(declaration.locator, tally));
  const elements = matching.flatMap((declaration) => (declaration.element === undefined ? [] : [declaration.element]));
  const element = elements.find((candidate) => candidate.route === route) ?? elements[0];
  return { declared: matching.length > 0, ...(element !== undefined ? { declaredAs: element } : {}) };
}

// The layout is on every screen, a parent page on the screens of its children. The home page is no parent: its
// declarations would hold everywhere, as a second layout. An action of the layout is held by the pages it was seen
// on.
function showsTheDeclaration(declaringRoute: string, route: string, seenOn: ReadonlySet<string>): boolean {
  if (declaringRoute === LAYOUT_ROUTE || declaringRoute === route) return true;
  if (route === LAYOUT_ROUTE) return [...seenOn].some((page) => page === declaringRoute || isParentRoute(declaringRoute, page));
  return isParentRoute(declaringRoute, route);
}

export function isParentRoute(parent: string, child: string): boolean {
  const parentSegments = parent.split('/').filter((segment) => segment !== '');
  const childSegments = child.split('/').filter((segment) => segment !== '');
  if (parentSegments.length === 0 || parentSegments.length >= childSegments.length) return false;
  return parentSegments.every((segment, index) => segment === childSegments[index] || segment.startsWith(':'));
}

/** A named container as the inventory of the screen says it, the way the actions inside it carry it. */
export function namedContainer(role: string, name: string): string {
  return `${role} « ${name} »`;
}

// The inventory names the container of a few roles; the browser tells the others it looked into. A role with no name
// tells nothing: every tab bar is a `tablist`.
function containerTold(within: Adapters.SerializedLocator, selector: string | undefined, inside: ReadonlySet<string> | undefined): boolean {
  if (within.kind === 'role') return within.name !== undefined;
  return selector !== undefined && inside !== undefined;
}
