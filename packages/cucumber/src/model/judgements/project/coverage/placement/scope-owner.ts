
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { plainCss } from '../../../../../vocabulary/plain-css';
import { declaresAction, isParentRoute, LAYOUT_ROUTE } from '../declarations/page-declarations';
import type { CoveragePage } from '../action-coverage';

export interface ScopedElement {
  readonly scopes?: Readonly<Record<string, number>>;
  readonly overlay?: Adapters.ReplayOverlay;
  readonly inside?: readonly string[];
}

// The whole screen holds every element, farther than any root a page or the layout declares.
const WHOLE_SCREEN_DEPTH = Number.MAX_SAFE_INTEGER;

const OVERLAY_KINDS: readonly string[] = ['DIALOG', 'MENU'];

/**
 * The page or the layout an element seen on a screen of `screen` belongs to: the one whose scope holds it nearest,
 * among the page on screen, the pages of its parent routes and the layout; for what shows outside every scope, the one
 * that declares the dialog or menu it stands in. Nobody otherwise. At equal depth the page on screen comes first: a
 * page of a parent route shown in the same root is shown instead of it, not around it.
 */
export function scopeOwnerOf(screen: string, element: ScopedElement, pages: readonly CoveragePage[]): string | undefined {
  const candidates = candidatesOn(screen, pages);
  let owner: string | undefined;
  let nearest = Infinity;
  for (const candidate of candidates) {
    const depth = depthOf(candidate, element);
    if (depth !== undefined && depth < nearest) {
      owner = routeOf(candidate);
      nearest = depth;
    }
  }
  if (owner !== undefined) return owner;
  const declaring = candidates.find((candidate) => declaresOverlayOf(candidate, element));
  return declaring === undefined ? undefined : routeOf(declaring);
}

function candidatesOn(screen: string, pages: readonly CoveragePage[]): CoveragePage[] {
  const contents = pages.filter((page) => page.kind === 'page' && page.route !== undefined);
  const shown = contents.filter((page) => page.route === screen);
  const parents = contents.filter((page) => isParentRoute(page.route!, screen)).sort((a, b) => b.route!.length - a.route!.length);
  return [...shown, ...parents, ...pages.filter((page) => page.kind === 'layout')];
}

function routeOf(page: CoveragePage): string {
  return page.kind === 'layout' ? LAYOUT_ROUTE : page.route!;
}

function depthOf(page: CoveragePage, element: ScopedElement): number | undefined {
  if (page.scope === undefined) return undefined;
  if ('wholeScreen' in page.scope) return WHOLE_SCREEN_DEPTH;
  const depths = page.scope.roots.flatMap((root) => element.scopes?.[root] ?? []);
  return depths.length === 0 ? undefined : Math.min(...depths);
}

function declaresOverlayOf(page: CoveragePage, element: ScopedElement): boolean {
  return page.regions.some((region) => region.kind !== undefined && OVERLAY_KINDS.includes(region.kind) && region.serialized !== undefined && standsIn(element, region.kind, region.serialized));
}

// A selector is told by the browser; a name is compared as a gesture finds it, to the dialog or to the menu's button.
function standsIn(element: ScopedElement, kind: string, declared: Adapters.SerializedLocator): boolean {
  const selector = plainCss(declared);
  if (selector !== undefined) return element.inside?.includes(selector) === true;
  const found = kind === 'MENU' ? element.overlay?.trigger : element.overlay;
  if (found === undefined) return false;
  return declaresAction(declared, { role: found.role, names: new Set([found.name]), testIds: new Set('testId' in found && found.testId !== undefined ? [found.testId] : []) });
}
