import type { PageAccess } from '../../../vocabulary/outcome-kind';
import type { PageRole } from '../../../vocabulary/page-access';
import type { WholeScreen } from '../../../vocabulary/page-scope';
import type { PlainLocator } from '../elements/locators';

/** One root of a scope: an element the browser finds by itself, never narrowed by another. */
export type ScopeRoot = PlainLocator & { readonly within?: never; readonly has?: never };

/**
 * Where a page is shown: what stands in it counts for the page, the rest does not. One element, the several roots of a
 * layout (header, footer, toaster), or the whole screen, said on purpose.
 */
export type PageScope = ScopeRoot | readonly ScopeRoot[] | WholeScreen;

// Under a symbol, so that every name stays the user's: an element may be called `description` or `route`. Shared
// through the registry, as the pages may be declared by a module loaded twice, the steps' copy and the hooks'.
export const PAGE_ATTRIBUTES: unique symbol = Symbol.for('semantic-cucumber.page-attributes');

export interface PageAttributes<R extends string = string> {
  readonly route: R;
  readonly description: string;
  readonly scope: PageScope;
  /** Defaults to `CONTENT`. */
  readonly role: PageRole;
  /** Who may see it, on a content page; none on a page a refusal lands on, nor on the layout. */
  readonly access?: PageAccess;
}

/** A page known by its route as written, so that opening it asks for exactly the parameters the route names. */
export interface RoutedPage<R extends string = string> {
  readonly [PAGE_ATTRIBUTES]: PageAttributes<R>;
}

export type AnyPage = RoutedPage;

export function attributesOf<R extends string>(page: RoutedPage<R>): PageAttributes<R> {
  return page[PAGE_ATTRIBUTES];
}

export function isPage(value: unknown): value is AnyPage {
  return typeof value === 'object' && value !== null && typeof (value as Partial<AnyPage>)[PAGE_ATTRIBUTES] === 'object';
}
