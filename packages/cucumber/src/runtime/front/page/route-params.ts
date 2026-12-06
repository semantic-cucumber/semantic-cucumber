import { attributesOf, type PageAttributes, type RoutedPage } from './page-attributes';

export type { RoutedPage } from './page-attributes';

type ParamNames<R extends string> = R extends `${string}:${infer Name}/${infer Rest}`
  ? Name | ParamNames<`/${Rest}`>
  : R extends `${string}:${infer Name}`
    ? Name
    : never;

/** The values a route's `:name` segments take: `'/orders/:orderId'` → `{ orderId }`. */
export type RouteParams<R extends string> = { readonly [K in ParamNames<R>]: string | number };

type Values = Readonly<Record<string, string | number>>;

export interface OpenOptions {
  readonly query?: Values;
}

/** A route read as a plain `string` says nothing of its parameters: they are then checked when the page opens. */
export type OpenParams<R extends string> = string extends R
  ? [params?: Values, options?: OpenOptions]
  : [ParamNames<R>] extends [never]
    ? [params?: Readonly<Record<string, never>>, options?: OpenOptions]
    : [params: RouteParams<R>, options?: OpenOptions];

const PARAMETER = /:([\p{L}\p{N}_]+)/gu;

// A key the route does not name would open the page without it: the scenario would test another screen.
export function pathToOpen(page: RoutedPage, params: Values = {}, options: OpenOptions = {}): string {
  const facts = attributesOf(page);
  const named = new Set([...facts.route.matchAll(PARAMETER)].map((match) => match[1]!));
  const unknown = Object.keys(params).find((key) => !named.has(key));
  if (unknown !== undefined) throw unknownParam(facts, unknown, [...named]);
  const path = facts.route.replace(PARAMETER, (_match, name: string) => {
    const value = params[name];
    if (value === undefined) throw missingParam(facts, name);
    return encodeURIComponent(String(value));
  });
  return `${path}${queryOf(options.query ?? {})}`;
}

function queryOf(query: Values): string {
  const written = new URLSearchParams(Object.entries(query).map(([name, value]) => [name, String(value)])).toString();
  return written === '' ? '' : `?${written}`;
}

function unknownParam(page: PageAttributes, name: string, named: readonly string[]): Error {
  const params = named.length === 0 ? '{}' : `{ ${named.map((each) => `${each}: …`).join(', ')} }`;
  return new Error(`The page "${page.description}" opens on ${page.route}, which names no :${name}. Give it as a query, as in open(page, ${params}, { query: { ${name}: … } }).`);
}

function missingParam(page: PageAttributes, name: string): Error {
  return new Error(`The page "${page.description}" opens on ${page.route}: give its ${name}, as in open(page, { ${name}: … }).`);
}
