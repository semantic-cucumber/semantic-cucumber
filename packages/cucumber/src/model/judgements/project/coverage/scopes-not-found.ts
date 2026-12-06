import { isParentRoute, LAYOUT_ROUTE } from './declarations/page-declarations';
import type { CoveragePage } from './action-coverage';
import type { MeasuredScreen } from './never-shown';

/** A page or the layout, and the roots of its scope that no screen held. */
export interface ScopeNotFound {
  readonly route: string;
  readonly roots: readonly string[];
}

/**
 * The roots of a declared scope that no screen held, where the page was looked for: on its own screens and those of the
 * pages under it, on every screen for the layout. Judged over all of them and never on one screen: a root is missing
 * while a page loads, and a banner closed is no longer there. Not found says two things the run cannot tell apart: a
 * selector written wrong, or an element the tests never showed. A page none of whose own screens was measured tells
 * nothing.
 */
export function scopesNotFoundOf(pages: readonly CoveragePage[], screens: readonly MeasuredScreen[]): ScopeNotFound[] {
  const told = screens.filter((screen) => screen.scopeRoots !== undefined);
  return pages.flatMap((page) => {
    const route = page.kind === 'layout' ? LAYOUT_ROUTE : page.route;
    if (route === undefined || page.scope === undefined || 'wholeScreen' in page.scope) return [];
    if (!told.some((screen) => route === LAYOUT_ROUTE || (screen.own && screen.page === route))) return [];
    const showing = told.filter((screen) => route === LAYOUT_ROUTE || screen.page === route || isParentRoute(route, screen.page));
    const roots = page.scope.roots.filter((root) => !showing.some((screen) => screen.scopeRoots!.includes(root)));
    return roots.length === 0 ? [] : [{ route, roots }];
  });
}
