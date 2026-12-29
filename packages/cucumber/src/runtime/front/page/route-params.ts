import { fillRoute, parameterNames, unnamedParameter, writtenParams, type ParameterNames } from '../../route-parameters';
import { attributesOf, type PageAttributes, type RoutedPage } from './page-attributes';

export type { RoutedPage } from './page-attributes';

/** The values a route's `:name` segments take: `'/orders/:orderId'` → `{ orderId }`. */
export type RouteParams<R extends string> = { readonly [K in ParameterNames<R>]: string | number };

type Values = Readonly<Record<string, string | number>>;

export interface OpenOptions {
  readonly query?: Values;
}

/** A route read as a plain `string` says nothing of its parameters: they are then checked when the page opens. */
export type OpenParams<R extends string> = string extends R
  ? [params?: Values, options?: OpenOptions]
  : [ParameterNames<R>] extends [never]
    ? [params?: Readonly<Record<string, never>>, options?: OpenOptions]
    : [params: RouteParams<R>, options?: OpenOptions];

// A key the route does not name would open the page without it: the scenario would test another screen.
export function pathToOpen(page: RoutedPage, params: Values = {}, options: OpenOptions = {}): string {
  const facts = attributesOf(page);
  const unknown = unnamedParameter(facts.route, params);
  if (unknown !== undefined) throw unknownParam(facts, unknown, parameterNames(facts.route));
  const path = fillRoute(facts.route, params, (name) => missingParam(facts, name));
  return `${path}${queryOf(options.query ?? {})}`;
}

function queryOf(query: Values): string {
  const written = new URLSearchParams(Object.entries(query).map(([name, value]) => [name, String(value)])).toString();
  return written === '' ? '' : `?${written}`;
}

function unknownParam(page: PageAttributes, name: string, named: readonly string[]): Error {
  const params = writtenParams(named);
  return new Error(`The page "${page.description}" opens on ${page.route}, which names no :${name}. Give it as a query, as in open(page, ${params}, { query: { ${name}: … } }).`);
}

function missingParam(page: PageAttributes, name: string): Error {
  return new Error(`The page "${page.description}" opens on ${page.route}: give its ${name}, as in open(page, { ${name}: … }).`);
}
