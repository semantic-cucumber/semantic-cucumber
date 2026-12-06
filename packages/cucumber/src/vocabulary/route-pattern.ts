/**
 * Whether an observed route is on the page a route pattern declares: a `:param` segment stands for one non-empty
 * segment. A page is known by its path, whatever the query of the address.
 */
export function routeMatchesPattern(pattern: string, route: string): boolean {
  const separator = route.indexOf('?');
  return pathMatches(pattern, separator < 0 ? route : route.slice(0, separator));
}

function pathMatches(pattern: string, path: string): boolean {
  const expectedSegments = pattern.split('/');
  const observedSegments = path.split('/');
  return (
    expectedSegments.length === observedSegments.length &&
    expectedSegments.every((segment, index) => segmentMatches(segment, observedSegments[index] ?? ''))
  );
}

function segmentMatches(expected: string, observed: string): boolean {
  return expected.startsWith(':') ? observed !== '' : expected === observed;
}

/**
 * How a page's route should be written, when it is not: from its first `/`, as the address of the browser reads it,
 * which `routeMatchesPattern` compares it to, and without a query, a page being known by its path. Nothing when it is
 * written so.
 */
export function pageRouteMiswritten(route: string): { readonly corrected?: string; readonly declaresAQuery?: true } | undefined {
  const fromItsFirstSlash = writtenFromItsFirstSlash(route);
  if (fromItsFirstSlash !== undefined && fromItsFirstSlash.corrected === undefined) return fromItsFirstSlash;
  const written = fromItsFirstSlash?.corrected ?? route;
  const query = written.indexOf('?');
  // Two pages that differ by their query would share every address of the screen: the report could not tell them apart.
  if (query >= 0) return { corrected: written.slice(0, query) || '/', declaresAQuery: true };
  return fromItsFirstSlash;
}

function writtenFromItsFirstSlash(route: string): { readonly corrected?: string } | undefined {
  if (route.startsWith('/')) return undefined;
  // An address, a wildcard, a path relative to the page shown or a fragment has no path to begin from: a slash in
  // front would only make another wrong route.
  if (route.includes('://') || /^[*.#\s]/u.test(route)) return {};
  return { corrected: `/${route}` };
}

