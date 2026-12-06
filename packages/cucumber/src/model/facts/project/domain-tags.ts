import type { HttpRoute } from '../../../analysis/declarations/actions';

/** The routes of a router, each given the tag the OpenAPI document puts on the same method and path. */
export function withOpenApiTags(routerRoutes: readonly HttpRoute[], documentRoutes: readonly HttpRoute[]): HttpRoute[] {
  const tagOf = new Map(documentRoutes.flatMap((route) => (route.tag === undefined ? [] : [[routeIdentity(route), route.tag] as const])));
  return routerRoutes.map((route) => {
    const tag = route.tag ?? tagOf.get(routeIdentity(route));
    return tag === undefined ? route : { ...route, tag };
  });
}

/** Each domain and its tags: the ones it declares in `domainTags`, else the tag of the same name. */
export function tagsOfDomains(
  domains: readonly string[],
  tags: readonly string[],
  declared: Readonly<Record<string, readonly string[]>>,
): Map<string, readonly string[]> {
  return new Map(domains.map((domain) => [domain, declared[domain] ?? tags.filter((tag) => comparable(tag) === comparable(domain))]));
}

function routeIdentity(route: HttpRoute): string {
  return `${route.method.toUpperCase()} ${route.path.replace(/\{[^}]+\}|:[A-Za-z0-9_]+/gu, '{}')}`;
}

function comparable(name: string): string {
  return name.toLowerCase().replace(/[-_]/gu, '');
}
