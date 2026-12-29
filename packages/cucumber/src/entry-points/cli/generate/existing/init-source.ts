import type { MessageKey, Translate } from '../../../../i18n';
import type { Indent } from '../../../../authoring/templates/templates';
import { templateExpression, type Connections, type SuiteVariable } from './connections';
import type { SuiteKind } from './suite-detection';

const INFRA_OF: Readonly<Record<SuiteKind, { readonly factory: string; readonly module: string }>> = {
  back: { factory: 'back', module: '@semantic-cucumber/system' },
  front: { factory: 'front', module: '@semantic-cucumber/system' },
};

/** The connections each kind of infra takes: a browser reaches no database, it reads the app it drives. */
export const CONNECTIONS_OF: Readonly<Record<SuiteKind, readonly (keyof Connections)[]>> = {
  back: ['baseUrl', 'database', 'broker', 'mock', 'cache'],
  front: ['baseUrl', 'mock'],
};

/**
 * The `init.ts` of a suite that already runs: its connections read the variables its own support
 * files read, with the same defaults — one place for the environment, not two that drift. No actor
 * and no system yet: `generate` adds them as the first scenario is migrated.
 */
export function existingInitSource(
  kind: SuiteKind,
  connections: Connections,
  variables: readonly SuiteVariable[],
  indent: Indent,
  translate: Translate<MessageKey>,
  unwired: readonly string[] = [],
): string {
  const expression = (template: string) => templateExpression(template, variables);
  const option = (method: string, key: string, template: string, last: boolean) =>
    callWithOption(method, key, expression(template), indent, last);
  const last = (kind: keyof Connections) => FAMILY_ORDER.filter((other) => connections[other] !== undefined).at(-1) === kind;
  const families = [
    ...(connections.database === undefined ? [] : [option('.withDatabase', 'url', connections.database, last('database'))]),
    // The bus client connects only once a view watches a topic: the line costs nothing before that.
    ...(connections.broker === undefined
      ? []
      : [`// ${translate('existing.initSource.busWithoutTopic')}`, option('.withBus', 'url', connections.broker, last('broker'))]),
    ...(connections.mock === undefined ? [] : [option('.withExternalApis', 'mockUrl', connections.mock, last('mock'))]),
    ...(connections.cache === undefined ? [] : [option('.withCache', 'url', connections.cache, last('cache'))]),
  ];
  const { factory, module } = INFRA_OF[kind];

  return [
    "import { initSemantics } from '@semantic-cucumber/cucumber';",
    `import { ${factory} } from '${module}';`,
    '',
    `// ${translate('existing.initSource.variables')}`,
    'const env = process.env;',
    `const infra = ${callWithOption(factory, 'baseUrl', expression(connections.baseUrl ?? ''), '', families.length === 0, 'const infra = ')}${families.map((family) => `\n${indent}${family}`).join('')};`,
    '',
    ...(unwired.length === 0 ? [] : [...unwired.map((line) => (line === '' ? '//' : `// ${line}`)), `// ${translate('existing.initSource.unwiredRemove')}`, '']),
    'initSemantics({',
    `${indent}infra,`,
    '});',
    '',
  ].join('\n');
}

const FAMILY_ORDER: readonly (keyof Connections)[] = ['database', 'broker', 'mock', 'cache'];

/** The width past which formatters put an object on several lines: the one the suites we met use. */
const PRINT_WIDTH = 120;

/**
 * `method({ key: value })`, on one line while it fits, else with the object opened on its own lines,
 * as a formatter writes it — so that the file passes the project's formatter untouched.
 */
function callWithOption(method: string, key: string, value: string, indent: Indent, last: boolean, prefix = ''): string {
  const oneLine = `${method}({ ${key}: ${value} })`;
  const width = prefix.length + (prefix === '' ? indent.length : 0) + oneLine.length + (last ? 1 : 0);
  if (width <= PRINT_WIDTH) return oneLine;
  const inner = prefix === '' ? `${indent}${indent}` : indent;
  const closing = prefix === '' ? indent : '';
  return `${method}({\n${inner}${key}: ${value},\n${closing}})`;
}
