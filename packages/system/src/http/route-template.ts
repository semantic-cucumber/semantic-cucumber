/**
 * A route as an operation declares it (`/orders/:orderId`, `/files/:name.json`): the one rule the browser's
 * interception, WireMock and the recorded calls follow, so that a stub answers the same calls whoever serves it.
 */

const PARAMETER = /:([A-Za-z_][A-Za-z0-9_]*)/g;

/** Values bound to a route: those its template names go to the path, the others to the query. */
export interface RouteBindings {
  readonly path: Readonly<Record<string, string>>;
  readonly query: Readonly<Record<string, string>>;
}

/** A bound name the template does not name, though it names a parameter much like it. */
export interface MisnamedParameter {
  readonly bound: string;
  readonly parameter: string;
}

export function parameterNamesOf(template: string): string[] {
  return [...template.matchAll(PARAMETER)].map((found) => found[1] ?? '');
}

export function bindingsOf(template: string, where: Readonly<Record<string, string>>): RouteBindings {
  const names = new Set(parameterNamesOf(template));
  const entries = Object.entries(where);
  return {
    path: Object.fromEntries(entries.filter(([name]) => names.has(name))),
    query: Object.fromEntries(entries.filter(([name]) => !names.has(name))),
  };
}

/**
 * The pattern of the paths a template matches, without anchors: WireMock's `urlPathPattern` matches it whole. An unbound
 * parameter is free within its segment; a bound one takes its value as written or as an encoding client sends it.
 */
export function routePattern(template: string, bound: Readonly<Record<string, string>> = {}): string {
  return withParameters(template, (name) => {
    const value = bound[name];
    return value === undefined ? '[^/]+' : eitherForm(value);
  });
}

/** The pattern that captures each parameter's value, in the order the template names them. */
export function capturingPattern(template: string): string {
  return withParameters(template, () => '([^/]+)');
}

/** The names bound as a query that read like a path parameter written otherwise: its start, or another case. */
export function misnamedParameters(template: string, where: Readonly<Record<string, string>>): MisnamedParameter[] {
  const names = parameterNamesOf(template);
  return Object.keys(bindingsOf(template, where).query).flatMap((bound) => {
    const parameter = names.find((name) => name.toLowerCase() === bound.toLowerCase() || name.startsWith(bound));
    return parameter === undefined ? [] : [{ bound, parameter }];
  });
}

function escapeForRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function withParameters(template: string, parameterPattern: (name: string) => string): string {
  return escapeForRegExp(template).replace(PARAMETER, (_, name: string) => parameterPattern(name));
}

function eitherForm(value: string): string {
  const encoded = encodeURIComponent(value);
  return encoded === value ? escapeForRegExp(value) : `(?:${escapeForRegExp(value)}|${escapeForRegExp(encoded)})`;
}
