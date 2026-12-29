import { LOCATOR_WRITTEN, PAGE_WRITTEN } from '../../vocabulary/page-spelling';
import type { ClassActorKind, DatabaseStore, InfraKind, InitDatabase, InitSetup, OperationFamily, PageScopeWritten, PageShown } from '../planning/request';
import { actorsModuleOf } from '../../support/module-specifier';
import { camelCase, labelOf, pascalCase } from '../planning/naming';

/** The indentation unit of the project, so a generated file reads like its neighbours. */
export type Indent = string;

export function actorSource(name: string, kind: ClassActorKind, infra: InfraKind): string {
  return [
    `import { Actors } from '${actorsModuleOf(infra)}';`,
    '',
    `export class ${pascalCase(name)} extends Actors.${kind} {}`,
    '',
  ].join('\n');
}

/** The first call an external API is declared with: the request the application makes to it. */
export interface DeclaredOperation {
  readonly name: string;
  readonly method: string;
  readonly path: string;
  /** A call that only reads is a query, an input of the use case; one that changes something, a command. */
  readonly reads: boolean;
  /** As the author said it; read from its name otherwise. */
  readonly description?: string;
}

export function systemSource(
  name: string,
  family: OperationFamily,
  withBehaviour: boolean,
  indent: Indent,
  operation?: DeclaredOperation,
): string {
  const declaration = [`${indent}name: '${name}',`, `${indent}operations: ${operation === undefined ? '{}' : `{ ${operation.name} }`},`];
  const variable = camelCase(name);
  const imports = operation === undefined ? "import { Systems } from '@semantic-cucumber/system';" : "import { Operation, Systems } from '@semantic-cucumber/system';";
  const operationLines = operation === undefined ? [] : [...operationDeclaration(operation, '', indent), ''];

  if (!withBehaviour) {
    return [imports, '', ...operationLines, `export const ${variable} = Systems.${family}.create({`, ...declaration, '});', ''].join('\n');
  }

  const className = pascalCase(name);
  return [
    imports,
    '',
    ...operationLines,
    `class ${className} extends Systems.${family}.with({`,
    ...declaration,
    '}) {}',
    '',
    `export const ${variable} = ${className}.create();`,
    '',
  ].join('\n');
}

/** A bus with the one topic a check reads, keyed by a name the code can use: `orders.placed` gives `ordersPlaced`. */
export function messageBusSource(name: string, topic: string, indent: Indent): string {
  return carrierSource('MessageBus', 'topic', `bus:${name}`, camelCase(name), `topics: { ${carriedKey(topic)}: topic(${quoted(topic)}) }`, indent);
}

/** A push channel with the one message a check reads. */
export function pushChannelSource(name: string, message: string, indent: Indent): string {
  return carrierSource('PushChannel', 'pushMessage', `push:${name}`, camelCase(name), `messages: { ${carriedKey(message)}: pushMessage(${quoted(message)}) }`, indent);
}

export type StorageArea = 'localStorage' | 'sessionStorage' | 'cookies';

/** What the browser keeps under one key; a cookie is read as text, its value seldom JSON. */
export function browserStorageSource(name: string, area: StorageArea, keyName: string, indent: Indent): string {
  const format = area === 'cookies' ? ", { format: 'text' }" : '';
  return [
    "import { storageKey, Systems } from '@semantic-cucumber/system';",
    '',
    `export const ${camelCase(name)} = Systems.BrowserStorage.create({`,
    `${indent}name: 'storage:${name}',`,
    `${indent}area: '${area}',`,
    `${indent}keys: { ${carriedKey(keyName)}: storageKey(${quoted(keyName)}${format}) },`,
    '});',
    '',
  ].join('\n');
}

/** The key a topic or a message takes in the code; what is not typed yet keeps its mark. */
export function carriedKey(carried: string): string {
  return camelCase(carried) || carried;
}

function quoted(text: string): string {
  return `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function carrierSource(kind: string, factory: string, name: string, variable: string, carried: string, indent: Indent): string {
  const imported = [factory, 'Systems'].sort((left, right) => left.localeCompare(right, 'en', { sensitivity: 'base' }));
  return [`import { ${imported.join(', ')} } from '@semantic-cucumber/system';`, '', `export const ${variable} = Systems.${kind}.create({`, `${indent}name: '${name}',`, `${indent}${carried},`, '});', ''].join('\n');
}

/** `const name = Operation.query({ description, match })`, each line at this margin. */
export function operationDeclaration(operation: DeclaredOperation, margin: string, indent: Indent): string[] {
  const description = (operation.description ?? labelOf(operation.name)).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return [
    `${margin}const ${operation.name} = Operation.${operation.reads ? 'query' : 'command'}({`,
    `${margin}${indent}description: '${description}',`,
    `${margin}${indent}match: { method: '${operation.method}', path: '${operation.path}' },`,
    `${margin}});`,
  ];
}

/** The type of a table's rows, its key in `tables` and its declaration line. */
export interface TableParts {
  readonly rowType: string;
  readonly key: string;
  readonly declaration: string;
}

/** What a view of each store declares, and the factory of one entry: rows in tables, documents in collections. */
export const STORE_SHAPES: Readonly<Record<DatabaseStore, { readonly family: string; readonly entries: string; readonly factory: string }>> = {
  sql: { family: 'SqlDatabase', entries: 'tables', factory: 'table' },
  mongo: { family: 'DocumentDatabase', entries: 'collections', factory: 'collection' },
};

export function tableParts(table: string, store: DatabaseStore = 'sql', key?: string): TableParts {
  // A qualified `base.table` keeps its base in the SQL name only.
  const bare = table.split('.').pop() ?? table;
  const rowType = `${pascalCase(bare)}Row`;
  return {
    rowType,
    key: camelCase(bare),
    declaration: `${camelCase(bare)}: ${STORE_SHAPES[store].factory}<${rowType}>('${table}'${key === undefined ? '' : `, { key: '${key}' }`})`,
  };
}

export function rowTypeSource(parts: TableParts): string {
  return `export type ${parts.rowType} = Record<string, unknown>;`;
}

function databaseViewClassName(view: string): string {
  return `${pascalCase(view)}Db`;
}

export function databaseViewVariable(view: string): string {
  return `${camelCase(view)}Db`;
}

/**
 * A database view, its first table declared, or none yet: `generate table` adds them. A class
 * rather than `create`, so the `reset` a scenario needs has its place to be written.
 */
export function databaseViewSource(
  view: string,
  table: string | undefined,
  indent: Indent,
  store: DatabaseStore = 'sql',
  database?: string,
  key?: string,
): string {
  const shape = STORE_SHAPES[store];
  const parts = table === undefined ? undefined : tableParts(table, store, key);
  const className = databaseViewClassName(view);
  return [
    `import { Systems${parts === undefined ? '' : `, ${shape.factory}`} } from '@semantic-cucumber/system';`,
    '',
    ...(parts === undefined ? [] : [rowTypeSource(parts), '']),
    `class ${className} extends Systems.${shape.family}.with({`,
    `${indent}name: 'db:${view}',`,
    ...(database === undefined ? [] : [`${indent}database: '${database}',`]),
    ...(parts === undefined
      ? [`${indent}${shape.entries}: {},`]
      : [`${indent}${shape.entries}: {`, `${indent}${indent}${parts.declaration},`, `${indent}},`]),
    '}) {}',
    '',
    `export const ${databaseViewVariable(view)} = ${className}.create();`,
    '',
  ].join('\n');
}

export function pageConstant(name: string): string {
  const pascal = pascalCase(name);
  return pascal.endsWith('Page') ? pascal : `${pascal}Page`;
}

/** How `UI.wholeScreen` is written, in a page and in the editor's field: one spelling. */
export const WHOLE_SCREEN_SOURCE = `${PAGE_WRITTEN}wholeScreen`;

/** A page as `generate page` writes it; without a scope, the page a wizard shows before its scope is answered. */
export function pageSource(name: string, route: string, scope: PageScopeWritten | undefined, shown: PageShown, indent: Indent): string {
  const imported = [...(shown.role === undefined ? [] : ['PageRole']), 'UI'];
  return [
    `import { ${imported.join(', ')} } from '@semantic-cucumber/cucumber';`,
    '',
    `export const ${pageConstant(name)} = ${PAGE_WRITTEN}page({`,
    `${indent}route: '${route}',`,
    ...(scope === undefined ? [] : [`${indent}scope: ${scopeSource(scope)},`]),
    shown.role === undefined ? `${indent}access: '${shown.access}',` : `${indent}role: PageRole.${shown.role},`,
    `${indent}description: '${labelOf(name)}',`,
    `${indent}elements: {},`,
    '});',
    '',
  ].join('\n');
}

function scopeSource(scope: PageScopeWritten): string {
  return scope.css === undefined ? WHOLE_SCREEN_SOURCE : `${LOCATOR_WRITTEN}css('${scope.css.replace(/[\\']/gu, (character) => `\\${character}`)}')`;
}

/**
 * A suite's `init.ts`: the infra built family by family, each connection read from the environment
 * first, so one suite reaches several targets and no secret is written in the repository.
 */
export function initSource(setup: InitSetup, indent: Indent): string {
  const lines = [
    "import { initSemantics } from '@semantic-cucumber/cucumber';",
    `import { ${setup.infra} } from '@semantic-cucumber/system';`,
    '',
    `const infra = ${setup.infra}({ baseUrl: ${readConnection(setup, 'APP_BASE_URL')} })${infraFamilies(setup, indent)};`,
    '',
    'initSemantics({',
    `${indent}infra,`,
    '});',
    '',
  ];
  return lines.join('\n');
}

/** The instance name of the document database when a SQL one already holds the default. */
export const DOCUMENTS_INSTANCE = 'documents';

/** A connection `init.ts` reads from the environment, and the default it falls back to. */
export interface InitConnection {
  readonly variable: string;
  readonly fallback: string;
}

/**
 * Every connection of a suite's `init.ts`, in the order it builds them. The file and the end of `init` both read this
 * list: written apart, the end of `init` named a `DB_HOST` the file never read.
 */
export function initConnections(setup: InitSetup): InitConnection[] {
  return [
    { variable: 'APP_BASE_URL', fallback: setup.baseUrl },
    ...(setup.databases ?? []).map((database) => ({ variable: databaseVariable(database), fallback: databaseFallback(database) })),
    ...(setup.kafka === true ? [{ variable: 'BROKER_URL', fallback: 'kafka://localhost:9092' }] : []),
    ...(setup.rabbitmq === true ? [{ variable: rabbitmqVariable(setup), fallback: 'amqp://localhost:5672' }] : []),
    ...(setup.redis === true ? [{ variable: 'REDIS_URL', fallback: 'redis://localhost:6379' }] : []),
    ...(setup.api === 'mock' ? [{ variable: 'MOCK_BASE_URL', fallback: 'http://localhost:8080' }] : []),
  ];
}

function databaseVariable(database: InitDatabase): string {
  if (database.store === 'mongo') return 'MONGO_URL';
  return database.instance === undefined ? 'DATABASE_URL' : `${database.instance.toUpperCase()}_URL`;
}

function databaseFallback(database: InitDatabase): string {
  if (database.store === 'mongo') return `mongodb://localhost:27017/${database.name}`;
  return database.engine === 'postgres' ? `postgres://postgres@localhost:5432/${database.name}` : `mysql://root@localhost:3306/${database.name}`;
}

// Beside Kafka, RabbitMQ is a second bus: its own variable, and a named instance in the infra.
function rabbitmqVariable(setup: InitSetup): string {
  return setup.kafka === true ? 'AMQP_URL' : 'BROKER_URL';
}

function infraFamilies(setup: InitSetup, indent: Indent): string {
  const families: string[] = [];
  // The URL carries the engine; a password is never written, only read from the environment.
  for (const database of setup.databases ?? []) {
    const named = database.instance === undefined ? '' : `'${database.instance}', `;
    families.push(`.withDatabase(${named}{ url: ${readConnection(setup, databaseVariable(database))} })`);
  }
  if (setup.kafka === true) families.push(`.withBus({ url: ${readConnection(setup, 'BROKER_URL')} })`);
  if (setup.rabbitmq === true) {
    const named = setup.kafka === true ? "'rabbitmq', " : '';
    families.push(`.withBus(${named}{ url: ${readConnection(setup, rabbitmqVariable(setup))} })`);
  }
  if (setup.redis === true) families.push(`.withCache({ url: ${readConnection(setup, 'REDIS_URL')} })`);
  if (setup.api === 'mock') families.push(`.withExternalApis({ mockUrl: ${readConnection(setup, 'MOCK_BASE_URL')} })`);
  if (setup.api === 'interception') families.push(".withExternalApis('interception')");
  return families.map((family) => `\n${indent}${family}`).join('');
}

function readConnection(setup: InitSetup, variable: string): string {
  const connection = initConnections(setup).find((candidate) => candidate.variable === variable);
  if (connection === undefined) throw new Error(`init.ts reads ${variable}, which this suite does not connect.`);
  return `process.env['${connection.variable}'] ?? '${connection.fallback}'`;
}

export function defaultBaseUrl(infra: InitSetup['infra']): string {
  return infra === 'back' ? 'http://localhost:3000' : 'http://localhost:4200';
}
