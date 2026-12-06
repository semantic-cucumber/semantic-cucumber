import { escapeRegExp } from '../../support/escape-regexp';

/** The structural part of the analysis' `ApiSystem` this module reads. */
export interface DeclaredApiSystem {
  readonly system: string;
  readonly backend?: string;
  readonly view: string;
  readonly endpoints: readonly { readonly method?: string; readonly path?: string; readonly description: string }[];
}

export interface DeclaredEndpoint {
  readonly system: string;
  readonly backend?: string;
  readonly view: string;
  readonly method: string;
  readonly path: string;
  readonly description: string;
}

/** Only routed endpoints can be recognized from a span; an outbox operation has no path. */
export function declaredEndpoints(apis: readonly DeclaredApiSystem[]): DeclaredEndpoint[] {
  return apis.flatMap((api) =>
    api.endpoints.flatMap((endpoint) =>
      endpoint.path
        ? [
            {
              system: api.system,
              ...(api.backend !== undefined ? { backend: api.backend } : {}),
              view: api.view,
              method: (endpoint.method ?? '').toUpperCase(),
              path: endpoint.path,
              description: endpoint.description,
            },
          ]
        : [],
    ),
  );
}

/**
 * A route (with `:params`) matches a concrete path as a SUFFIX: the SUT prefixes a base URL
 * the corpus never repeats.
 */
export function routeMatchesPath(route: string | undefined, concretePath: string | undefined): boolean {
  if (!route || !concretePath) return false;
  const pattern = route
    .split('/')
    .map((segment) => (segment.startsWith(':') ? '[^/]+' : escapeRegExp(segment)))
    .join('/');
  try {
    return new RegExp(`${pattern}$`).test(concretePath);
  } catch {
    return false;
  }
}

/** An endpoint declared without a method matches any method. */
export function matchDeclaredEndpoint(
  endpoints: readonly DeclaredEndpoint[],
  method: string,
  path: string,
): DeclaredEndpoint | undefined {
  return endpoints.find(
    (endpoint) => (!endpoint.method || endpoint.method === method) && routeMatchesPath(endpoint.path, path),
  );
}
