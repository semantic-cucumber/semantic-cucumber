import type { HttpRoute } from '../../../../analysis/declarations/actions';
import { tagsOfDomains } from '../../../facts/project/domain-tags';
import { countedRoutes, routeOfCall } from './http-coverage';

export interface DomainUseCase {
  readonly domain: string;
  readonly name: string;
  readonly routes: readonly HttpRoute[];
}

export interface DomainRoutesTaggedElsewhere {
  readonly domain: string;
  readonly tags: readonly string[];
  /** The domains these tags attach the routes to. */
  readonly owners: readonly string[];
  readonly routes: readonly { readonly method: string; readonly path: string; readonly useCase: string }[];
}

export function domainUseCasesOf(
  actions: readonly { readonly description: string; readonly routes: readonly HttpRoute[] }[],
  index: { domainOf(name: string): string },
): DomainUseCase[] {
  return actions.map((action) => ({ domain: index.domainOf(action.description), name: action.description, routes: action.routes }));
}

export function routesTaggedElsewhereOf(
  routes: readonly HttpRoute[],
  declared: Readonly<Record<string, readonly string[]>>,
  domains: readonly string[],
  useCases: readonly DomainUseCase[],
  exclude: readonly string[] = [],
): DomainRoutesTaggedElsewhere[] {
  const tags = [...new Set(routes.flatMap((route) => route.tag ?? []))];
  return routesTaggedElsewhere(routes, useCases, tagsOfDomains(domains, tags, declared), exclude);
}

/**
 * The routes of a domain are those of its tags, whatever its use cases call. A route they call under the tag
 * of another domain is counted there, which the domain whose use cases call it is told. A route under a tag no domain
 * takes is outside every domain, which the suggestion of a tag tells.
 */
export function routesTaggedElsewhere(
  inventory: readonly HttpRoute[],
  useCases: readonly DomainUseCase[],
  tagsByDomain: ReadonlyMap<string, readonly string[]>,
  exclude: readonly string[] = [],
): DomainRoutesTaggedElsewhere[] {
  const counted = new Set(countedRoutes(inventory, exclude));
  const ownersOf = (tag: string): string[] => [...tagsByDomain].filter(([, tags]) => tags.includes(tag)).map(([domain]) => domain);
  const found = new Map<string, Map<string, { readonly method: string; readonly path: string; readonly tag: string; readonly useCase: string }>>();
  for (const useCase of useCases) {
    const own = tagsByDomain.get(useCase.domain);
    if (own === undefined) continue;
    for (const call of useCase.routes) {
      // Matched against the whole inventory: an excluded route that fits the call better must not hand it to another.
      const route = routeOfCall(call, inventory);
      if (route?.tag === undefined || !counted.has(route) || own.includes(route.tag) || ownersOf(route.tag).length === 0) continue;
      const routes = found.get(useCase.domain) ?? new Map();
      const key = `${route.method.toUpperCase()} ${route.path}`;
      if (!routes.has(key)) routes.set(key, { method: route.method, path: route.path, tag: route.tag, useCase: useCase.name });
      found.set(useCase.domain, routes);
    }
  }
  return [...found].map(([domain, routes]) => {
    const tags = [...new Set([...routes.values()].map((route) => route.tag))];
    return { domain, tags, owners: [...new Set(tags.flatMap(ownersOf))], routes: [...routes.values()].map(({ method, path, useCase }) => ({ method, path, useCase })) };
  });
}
