import { INVENTORY_NAME_LENGTH } from '../../../../vocabulary/inventory-limits';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { declaresAction, isParentRoute, LAYOUT_ROUTE, seenAction, type DeclaredElement, type SeenElement } from './declarations/page-declarations';
import type { CoveragePage } from './action-coverage';

export interface MeasuredScreen {
  /** The page of the screen, or its path when no page declares it. */
  readonly page: string;
  /** Whether the address is the page's own, not one under it that no page declares. */
  readonly own: boolean;
  readonly elements: readonly SeenElement[];
  /** The roots of the declared scopes the screen held; none when the page could not tell. */
  readonly scopeRoots?: readonly string[];
  /** The inventory kept only its first elements. */
  readonly cut?: true;
  /** The actions the screen showed in shadow roots, where the inventory does not look. */
  readonly inShadow?: number;
}

// The inventory lists each of these under the role and the name a declaration by name looks for. A group is seen
// through its choices only, a box may be hidden behind its label, and a test id or a selector may designate an element
// the inventory does not list.
const LISTED_KINDS: readonly string[] = ['BUTTON', 'LINK', 'TEXTBOX'];

/**
 * The actions a page declares by their name that no measured screen showed: on the screens of the page, of the pages
 * under it, or on every screen for the layout. A page none of whose own screens was measured tells nothing, nor one a
 * screen of which listed less than it showed: an inventory cut short, or actions in a shadow root.
 */
export function neverShownOf(pages: readonly CoveragePage[], screens: readonly MeasuredScreen[]): DeclaredElement[] {
  return pages.flatMap((page) => {
    const route = page.kind === 'layout' ? LAYOUT_ROUTE : page.route;
    if (route === undefined || !screens.some((screen) => route === LAYOUT_ROUTE || (screen.own && screen.page === route))) return [];
    const showing = screens.filter((screen) => route === LAYOUT_ROUTE || screen.page === route || isParentRoute(route, screen.page));
    if (showing.some((screen) => screen.cut === true || (screen.inShadow ?? 0) > 0)) return [];
    const seen = showing.flatMap((screen) => screen.elements).map(seenAction);
    return page.regions.flatMap((region) => {
      const locator = region.serialized;
      if (region.key === undefined || locator === undefined || region.kind === undefined) return [];
      if (!LISTED_KINDS.includes(region.kind) || !namedWhole(locator)) return [];
      return seen.some((element) => declaresAction(locator, element)) ? [] : [{ route, key: region.key }];
    });
  });
}

// The name the inventory would show whole: a longer one is cut, and compares to no declaration.
function namedWhole(locator: Adapters.SerializedLocator): boolean {
  const name = locator.kind === 'role' ? locator.name : locator.kind === 'label' ? locator.value : undefined;
  return name !== undefined && name.length <= INVENTORY_NAME_LENGTH;
}
