/** A variable the suite reads, and the default it falls back to when the source says. */
export interface SuiteVariable {
  readonly name: string;
  readonly fallback?: string;
}

/**
 * A URL built from the suite's variables: `mysql://${DB_USER}@${DB_HOST}/app`. Written in
 * that form by the person (an option, an answer) and turned into code reading the environment.
 */
export type UrlTemplate = string;

/** The connections an `init.ts` declares, each read from the environment the suite already uses. */
export interface Connections {
  readonly baseUrl?: UrlTemplate;
  readonly database?: UrlTemplate;
  readonly broker?: UrlTemplate;
  readonly mock?: UrlTemplate;
  readonly cache?: UrlTemplate;
}

const CONNECTION_KINDS = ['baseUrl', 'database', 'broker', 'mock', 'cache'] as const;
export type ConnectionKind = (typeof CONNECTION_KINDS)[number];

/** `process.env.X ?? 'v'`, `process.env['X'] || "v"`, or a bare read: the forms a support file uses. */
const ENVIRONMENT_READ =
  /process\.env(?:\.([A-Z][A-Z0-9_]*)|\[\s*['"]([A-Z][A-Z0-9_]*)['"]\s*\])(?:\s*(?:\?\?|\|\|)\s*['"`]([^'"`]*)['"`])?/g;

/** The variables these sources read, each once, with the first default found. */
export function readSuiteVariables(sources: readonly string[]): SuiteVariable[] {
  const found = new Map<string, SuiteVariable>();
  for (const source of sources) {
    for (const match of source.matchAll(ENVIRONMENT_READ)) {
      const name = match[1] ?? match[2] ?? '';
      const fallback = match[3];
      const known = found.get(name);
      if (known === undefined || (known.fallback === undefined && fallback !== undefined)) {
        found.set(name, fallback === undefined ? { name } : { name, fallback });
      }
    }
  }
  return [...found.values()];
}

/**
 * The connections these variables suggest, by their conventional names. A proposal, confirmed or
 * edited by the person: a name is a hint, never a certainty.
 */
export function proposeConnections(variables: readonly SuiteVariable[], dependencies: readonly string[]): Connections {
  const names = variables.map((variable) => variable.name);
  const first = (pattern: RegExp, except?: RegExp) => names.find((name) => pattern.test(name) && !except?.test(name));
  const reference = (name: string | undefined) => (name === undefined ? undefined : `\${${name}}`);

  const mock = first(/(MOCK|WIREMOCK|STUB)[A-Z0-9_]*URL$/);
  // `SERVICE_URL` only as a whole name: `PAYMENT_SERVICE_URL` is the address of a dependency.
  const baseUrl = first(/(BASE_URL|API_URL|APP_URL)$/, /MOCK|WIREMOCK|STUB/) ?? first(/^(TEST_|E2E_|INTEGRATION_)?(SERVICE|SERVER|APPLICATION)_URL$/);
  const databaseUrl = first(/^(DATABASE|DB)_URL$|_DATABASE_URL$|_DB_URL$/);
  const brokerUrl = first(/BROKER_URL$/);
  const broker = first(/KAFKA_BROKERS?$|_BROKERS?$/);
  const cacheUrl = first(/REDIS_URL$|CACHE_URL$/);

  return {
    ...(baseUrl === undefined ? {} : { baseUrl: reference(baseUrl) }),
    ...(databaseUrl !== undefined ? { database: reference(databaseUrl) } : composedDatabase(names, dependencies)),
    ...(brokerUrl !== undefined ? { broker: reference(brokerUrl) } : broker !== undefined ? { broker: `kafka://\${${broker}}` } : {}),
    ...(mock === undefined ? {} : { mock: reference(mock) }),
    ...(cacheUrl !== undefined ? { cache: reference(cacheUrl) } : composedCache(names)),
  };
}

/** `mysql://${USER}:${PASSWORD}@${HOST}:${PORT}/${NAME}` from `<prefix>DB_HOST` and its siblings. */
function composedDatabase(names: readonly string[], dependencies: readonly string[]): { database?: UrlTemplate } {
  const host = names.find((name) => /DB_HOST$/.test(name));
  if (host === undefined) return {};
  const prefix = host.slice(0, -'HOST'.length);
  const part = (suffix: string) => (names.includes(`${prefix}${suffix}`) ? `\${${prefix}${suffix}}` : undefined);
  const engine = dependencies.includes('pg') ? 'postgres' : 'mysql';
  const user = part('USER') ?? part('USERNAME');
  const password = part('PASSWORD');
  const credentials = user === undefined ? '' : `${user}${password === undefined ? '' : `:${password}`}@`;
  const port = part('PORT');
  const database = part('NAME') ?? part('DATABASE') ?? '';
  return { database: `${engine}://${credentials}\${${host}}${port === undefined ? '' : `:${port}`}/${database}` };
}

/** `redis://${HOST}:${PORT}` from `<prefix>REDIS_HOST` and its port. */
function composedCache(names: readonly string[]): { cache?: UrlTemplate } {
  const host = names.find((name) => /REDIS_HOST$/.test(name));
  if (host === undefined) return {};
  const port = names.find((name) => name === `${host.slice(0, -'HOST'.length)}PORT`);
  return { cache: `redis://\${${host}}${port === undefined ? '' : `:\${${port}}`}` };
}

/** The variables a template reads, in order. */
export function templateVariables(template: UrlTemplate): string[] {
  return [...template.matchAll(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((match) => match[1] ?? '');
}

/**
 * The TypeScript expression of a template, each variable read from `env` with the suite's own
 * default: a single variable stays a plain read, anything else a template literal.
 */
export function templateExpression(template: UrlTemplate, variables: readonly SuiteVariable[]): string {
  const read = (name: string) => {
    const fallback = variables.find((variable) => variable.name === name)?.fallback;
    return fallback === undefined ? `env.${name}` : `(env.${name} ?? ${quote(fallback)})`;
  };
  const only = /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(template)?.[1];
  if (only !== undefined) return read(only).replace(/^\((.*)\)$/, '$1');
  if (templateVariables(template).length === 0) return quote(template);

  // Inside `${}` a read needs no parentheses: formatters remove them, and a reader stumbles on them.
  const body = template
    .replace(/`/g, '\\`')
    .replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name: string) => `\${${read(name).replace(/^\((.*)\)$/, '$1')}}`);
  return `\`${body}\``;
}

function quote(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}
