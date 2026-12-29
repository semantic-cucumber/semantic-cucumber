import type { MessageKey, Translate } from '../../../../i18n';
import { templateVariables, type ConnectionKind, type Connections, type SuiteVariable } from './connections';

/** A connection of `init.ts` that a variable's name points to, and what the connection accepts. */
interface Wiring {
  readonly method: string;
  /** The word of a variable's name that points to this connection. */
  readonly names: RegExp;
  /** The options the method takes, each with the end of a variable's name that sets it. */
  readonly options: readonly { readonly option: string; readonly suffix: RegExp }[];
  /** How to wire a variable the method has no option for. */
  readonly fallback: (variable: string) => string;
}

const WIRINGS: Readonly<Partial<Record<ConnectionKind, Wiring>>> = {
  broker: {
    method: 'withBus',
    names: /(^|_)(KAFKA|TOPICS?|BROKERS?|GROUP|CLIENT_ID|AMQP|RABBIT(MQ)?|EXCHANGE)(_|$)/,
    options: [
      { option: 'topicPrefix', suffix: /TOPIC_PREFIX$|PREFIX$/ },
      { option: 'groupId', suffix: /GROUP(_ID)?$/ },
      { option: 'clientId', suffix: /CLIENT_ID$/ },
      { option: 'exchange', suffix: /EXCHANGE$/ },
    ],
    fallback: (variable) => `.withBus({ url: …, topicPrefix: env.${variable} })`,
  },
  database: {
    method: 'withDatabase',
    names: /(^|_)(DB|DATABASE|MYSQL|POSTGRES(QL)?|PG|MONGO(DB)?)(_|$)/,
    options: [],
    fallback: (variable) => `.withDatabase('second', { url: env.${variable} })`,
  },
  cache: {
    method: 'withCache',
    names: /(^|_)(REDIS|CACHE)(_|$)/,
    options: [],
    fallback: (variable) => `.withCache('second', { url: env.${variable} })`,
  },
  mock: {
    method: 'withExternalApis',
    names: /(^|_)(MOCK|WIREMOCK|STUBS?|MAPPINGS?)(_|$)/,
    options: [{ option: 'baseline', suffix: /MAPPINGS?(_DIR|_PATH)?$|FILES(_DIR|_PATH)?$/ }],
    fallback: (variable) => `.withExternalApis({ mockUrl: …, baseline: { mappings: env.${variable} } })`,
  },
};

const ACCEPTED: Readonly<Record<string, string>> = {
  withBus: 'topicPrefix, groupId, clientId, exchange (AMQP)',
  withDatabase: "{ url }; another database is declared by name, withDatabase('name', { url })",
  withCache: "{ url }; another cache is declared by name, withCache('name', { url })",
  withExternalApis: 'mockUrl, baseline: { mappings, files }',
};

export interface UnwiredGroup {
  readonly method: string;
  readonly variables: readonly SuiteVariable[];
}

export interface UnwiredVariables {
  /** Variables whose name points to a connection `init.ts` writes. */
  readonly groups: readonly UnwiredGroup[];
  /** Variables whose name points to no connection `init.ts` writes. */
  readonly unknown: readonly SuiteVariable[];
}

/**
 * What the suite reads and `init.ts` does not use: a fact, unlike a guess at the variable's role.
 * Its name only points to the connection it may belong to, so that the warning shows the options
 * of the right method; a wrong guess puts the warning under the wrong heading and breaks nothing.
 */
export function unwiredVariables(
  variables: readonly SuiteVariable[],
  connections: Connections,
  kinds: readonly ConnectionKind[],
): UnwiredVariables {
  const used = new Set(Object.values(connections).flatMap((template) => (template === undefined ? [] : templateVariables(template))));
  const unwired = variables.filter((variable) => !used.has(variable.name));
  const groups = new Map<string, SuiteVariable[]>();
  const unknown: SuiteVariable[] = [];
  // A connection declined (`none`) or absent is the person's choice: the warning does not reopen it.
  const written = kinds.filter((kind) => connections[kind] !== undefined);
  for (const variable of unwired) {
    const wiring = written.map((kind) => WIRINGS[kind]).find((candidate) => candidate?.names.test(variable.name));
    if (wiring === undefined) unknown.push(variable);
    else groups.set(wiring.method, [...(groups.get(wiring.method) ?? []), variable]);
  }
  return { groups: [...groups].map(([method, grouped]) => ({ method, variables: grouped })), unknown };
}

/** The warning, said once in the console and written again in `init.ts`, where it outlives the command. */
export function describeUnwired(unwired: UnwiredVariables, translate: Translate<MessageKey>): string[] {
  const lines = unwired.groups.flatMap(({ method, variables }, index) => [
    ...(index === 0 ? [] : ['']),
    translate('existing.unwired.title', { method }),
    ...variables.map((variable) => `    ${variable.name}${variable.fallback === undefined ? '' : `   (default '${variable.fallback}')`}`),
    `  ${translate('existing.unwired.accepts', { method, options: ACCEPTED[method] ?? '' })}`,
    `    ${example(method, variables[0])}`,
  ]);
  if (unwired.unknown.length > 0) {
    if (lines.length > 0) lines.push('');
    lines.push(translate('existing.unwired.unknown', { names: unwired.unknown.map((variable) => variable.name).join(', ') }));
  }
  return lines;
}

function example(method: string, variable: SuiteVariable | undefined): string {
  const wiring = Object.values(WIRINGS).find((candidate) => candidate?.method === method);
  if (wiring === undefined || variable === undefined) return '';
  const option = wiring.options.find((candidate) => candidate.suffix.test(variable.name))?.option;
  if (option === undefined) return wiring.fallback(variable.name);
  const read = `env.${variable.name}${variable.fallback === undefined ? '' : ` ?? '${variable.fallback}'`}`;
  return option === 'baseline'
    ? `.${method}({ baseUrl: …, baseline: { mappings: ${read} } })`
    : `.${method}({ url: …, ${option}: ${read} })`;
}
