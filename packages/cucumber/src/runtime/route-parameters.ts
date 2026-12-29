const PARAMETER = /:([\p{L}\p{N}_]+)/gu;

// The punctuation that ends a name in `PARAMETER`, spelled out because a type cannot say "not a letter nor a digit".
type Delimiter =
  | '/' | '.' | '-' | '~' | ',' | ';' | '=' | '&' | '?' | '#' | '(' | ')' | '@' | '!' | '$' | "'" | '*' | '+' | ' ' | ':'
  | '{' | '}' | '[' | ']' | '|' | '^' | '<' | '>' | '"' | '%' | '\\' | '`';

type LeadingName<S extends string, Name extends string = ''> = S extends `${infer Character}${infer Rest}`
  ? Character extends Delimiter
    ? Name
    : LeadingName<Rest, `${Name}${Character}`>
  : Name;

export type ParameterNames<R extends string> = R extends `${string}:${infer Rest}`
  ? Exclude<LeadingName<Rest>, ''> | ParameterNames<Rest>
  : never;

export function parameterNames(route: string): readonly string[] {
  return [...route.matchAll(PARAMETER)].map((match) => match[1]!);
}

export function unnamedParameter(route: string, params: object): string | undefined {
  const named = new Set(parameterNames(route));
  return Object.keys(params).find((key) => !named.has(key));
}

export function fillRoute(route: string, params: Readonly<Record<string, string | number>>, missing: (name: string) => Error): string {
  return route.replace(PARAMETER, (_match, name: string) => {
    const value = params[name];
    if (value === undefined) throw missing(name);
    return encodeURIComponent(String(value));
  });
}

export function writtenParams(names: readonly string[]): string {
  return names.length === 0 ? '{}' : `{ ${names.map((name) => `${name}: …`).join(', ')} }`;
}
