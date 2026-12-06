import { LAYOUT_ROUTE, recordedScopeOf, type RecordedPageScope } from '../../../vocabulary/page-scope';
import { attributesOf, type AnyPage } from './page-attributes';

interface ListedPage {
  readonly page: AnyPage;
  readonly scope: RecordedPageScope;
}

/**
 * Where each page listed is shown, as the run records it. A page shown where the layout is shown is refused: an element
 * there would stand as near to both, and nothing on screen would tell whose it is.
 */
export function listedScopesOf(pages: readonly AnyPage[]): RecordedPageScope[] {
  const listed = pages.map((page): ListedPage => ({ page, scope: recordedScopeOf(attributesOf(page).route, attributesOf(page).scope) }));
  const layouts = listed.filter(({ scope }) => scope.route === LAYOUT_ROUTE);
  for (const layout of layouts) for (const page of listed.filter(({ scope }) => scope.route !== LAYOUT_ROUTE)) refuseSharedRoot(page, layout);
  return listed.map(({ scope }) => scope);
}

function refuseSharedRoot(page: ListedPage, layout: ListedPage): void {
  const shared = sharedPlaceOf(page.scope, layout.scope);
  if (shared === undefined) return;
  const { route, description } = attributesOf(page.page);
  const layoutNamed = attributesOf(layout.page).description;
  throw new Error(
    shared === WHOLE_SCREEN_SHARED
      ? `The page "${description}" (${route}) and the layout "${layoutNamed}" are both shown on the whole screen. Give one of them the element only it is shown in.`
      : `The page "${description}" (${route}) and the layout "${layoutNamed}" are both shown in ${shared}. Give the page the element only it is shown in.`,
  );
}

const WHOLE_SCREEN_SHARED = Symbol('whole screen');

function sharedPlaceOf(page: RecordedPageScope, layout: RecordedPageScope): string | typeof WHOLE_SCREEN_SHARED | undefined {
  if ('wholeScreen' in page && 'wholeScreen' in layout) return WHOLE_SCREEN_SHARED;
  if (!('roots' in page) || !('roots' in layout)) return undefined;
  return page.roots.find((root) => layout.roots.includes(root));
}
