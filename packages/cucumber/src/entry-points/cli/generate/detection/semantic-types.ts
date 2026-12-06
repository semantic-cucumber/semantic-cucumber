import fs from 'node:fs';
import path from 'node:path';
import { directoryEntries } from '../../../../support/directory-entries';
import { actorRegistrations } from '../../../../analysis/declarations/actor-kinds';
import { readMessageFactories } from '../../../../analysis/declarations/events';
import { blankComments } from '../../../../analysis/sources/source-text';
import type { FileWrite } from '../../../../authoring/planning/plan';
import { indentOfSource } from '../../../../authoring/source/source-indent';
import type { Indent } from '../../../../authoring/templates/templates';

/** The file the generator owns, next to `init.ts`. */
export const SEMANTIC_TYPES_FILE = 'semantic-types.generated.ts';

const PACKAGE = '@semantic-cucumber/cucumber';

/**
 * The generated augmentation of `SemanticTypes`, from the actors `init.ts` declares: each actor
 * type becomes a typed placeholder, `{customer}` holding a `Customer`. The classes are imported
 * from where `init.ts` imports them, so the file sits next to it and resolves the same way.
 */
export function semanticTypesSource(
  initSource: string,
  suiteSources: readonly string[] = [],
  indent: Indent = indentOfSource(initSource) ?? '  ',
): string {
  const member = `${indent}${indent}`;
  const imports = importedNames(initSource);
  const entries = actorRegistrations(initSource);
  const used = new Map<string, string[]>();

  const members = entries.map(([type, value]) => {
    const root = value.split('.')[0] ?? value;
    const imported = imports.get(root);
    if (imported === undefined) return `${member}${key(type)}: unknown; // ${value}: not imported by init.ts`;
    // Imported under its own name, a name of the package is shadowed by the augmentation of that package: unused, or unresolved.
    if (imported.from === PACKAGE) {
      const alias = `Library${imported.name}`;
      used.set(PACKAGE, [...new Set([...(used.get(PACKAGE) ?? []), `${imported.name} as ${alias}`])]);
      return `${member}${key(type)}: InstanceType<typeof ${alias}${value.slice(root.length)}>;`;
    }
    used.set(imported.from, [...new Set([...(used.get(imported.from) ?? []), root])]);
    return `${member}${key(type)}: InstanceType<typeof ${value}>;`;
  });

  const actors = new Set(entries.map(([type]) => type));
  const suite = [...suiteParameterTypes(suiteSources)].filter(([name]) => !actors.has(name));
  const suiteMembers = suite.filter(([, type]) => type !== 'unknown').map(([name, type]) => `${member}${key(name)}: ${type};`);
  // A type left unread is only named: a value here would forbid the suite to declare it in SemanticTypes.
  const unreadMembers = suite.filter(([, type]) => type === 'unknown').map(([name]) => `${member}${key(name)}: true;`);

  const factories = [...new Set([initSource, ...suiteSources].flatMap(readMessageFactories))];
  const factoryMembers = factories.map((name) => `${member}${key(name)}: true;`);

  const importLines = [...used].sort(([a], [b]) => a.localeCompare(b)).map(([from, names]) => `import type { ${names.sort().join(', ')} } from '${from}';`);
  return [
    '// Kept in step with init.ts by run, check and generate. Do not edit; commit it.',
    ...importLines,
    '',
    `declare module '${PACKAGE}' {`,
    `${indent}interface SemanticActors {`,
    ...members,
    `${indent}}`,
    ...(suiteMembers.length === 0 ? [] : ['', `${indent}interface SemanticTypes {`, ...suiteMembers, `${indent}}`]),
    ...(unreadMembers.length === 0 ? [] : ['', `${indent}interface SemanticTypeNames {`, ...unreadMembers, `${indent}}`]),
    ...(factoryMembers.length === 0 ? [] : ['', `${indent}interface SemanticMessageFactories {`, ...factoryMembers, `${indent}}`]),
    '',
    `${indent}interface SemanticTypesLoaded {`,
    `${member}loaded: true;`,
    `${indent}}`,
    '}',
    '',
    // A file without import is a script, where `declare module` would replace the package instead of augmenting it.
    'export {};',
    '',
  ].join('\n');
}

/**
 * The suite's `defineParameterType` names, with what their transformer gives,
 * read without running: what its return annotation says, a string when there is none or it
 * returns its argument, a number for `Number`/`parseInt`/`parseFloat`, `unknown` otherwise —
 * never a guess. An `unknown` one is left for the suite to declare in `SemanticTypes`.
 */
export function suiteParameterTypes(sources: readonly string[]): Map<string, 'string' | 'number' | 'unknown'> {
  const types = new Map<string, 'string' | 'number' | 'unknown'>();
  for (const source of sources) {
    const content = blankComments(source);
    for (const call of content.matchAll(/defineParameterType\s*\(\s*\{/gu)) {
      const body = balancedObject(content, (call.index ?? 0) + call[0].length - 1);
      const name = /\bname\s*:\s*['"]([^'"]+)['"]/u.exec(body)?.[1];
      if (name !== undefined) types.set(name, transformerType(body));
    }
  }
  return types;
}

function transformerType(definition: string): 'string' | 'number' | 'unknown' {
  const transformer = /\btransformer\s*:\s*([\s\S]*)$/u.exec(definition)?.[1];
  if (transformer === undefined) return 'string';
  const annotated = /^(?:function\s*)?\([^)]*\)\s*:\s*(string|number)\s*(?:=>|\{)/u.exec(transformer.trim())?.[1];
  if (annotated === 'string' || annotated === 'number') return annotated;
  const identity = /^\(?\s*([\p{L}\p{N}_$]+)\s*(?::\s*string\s*)?\)?\s*(?::\s*string\s*)?=>\s*\1\b\s*[,}]?\s*$/u;
  if (identity.test(transformer.trim().replace(/,\s*$/u, '').replace(/\}\s*$/u, '').trim())) return 'string';
  if (/=>\s*(?:Number|parseInt|parseFloat|Number\.parseInt|Number\.parseFloat)\s*\(/u.test(transformer)) return 'number';
  return 'unknown';
}

function balancedObject(content: string, opening: number): string {
  let depth = 0;
  for (let index = opening; index < content.length; index += 1) {
    if (content[index] === '{') depth += 1;
    if (content[index] === '}') depth -= 1;
    if (depth === 0) return content.slice(opening + 1, index);
  }
  return content.slice(opening + 1);
}

/** The actor types the generated file declares, to compare with those `initSemantics` declares. */
export function generatedTypeNames(generatedSource: string): string[] {
  const bodies = [...generatedSource.matchAll(/interface\s+Semantic(?:Actors|Types|TypeNames)\s*\{([\s\S]*?)\n\s*\}/gu)].map((match) => match[1] ?? '');
  return bodies.flatMap((body) => [...body.matchAll(/^\s*('[^']+'|[\p{L}\p{N}_$]+)\s*:/gmu)].map((match) => (match[1] ?? '').replace(/^'|'$/g, '')));
}

export interface SemanticTypesDrift {
  /** Declared in `initSemantics`, absent from the generated file. */
  readonly missing: readonly string[];
  /** In the generated file, no longer declared. */
  readonly stale: readonly string[];
}

/** How the generated file and the declared actors differ; undefined when they agree. */
export function semanticTypesDrift(generatedSource: string, declared: readonly string[]): SemanticTypesDrift | undefined {
  const generated = new Set(generatedTypeNames(generatedSource));
  const actual = new Set(declared);
  const missing = declared.filter((name) => !generated.has(name));
  const stale = [...generated].filter((name) => !actual.has(name));
  return missing.length === 0 && stale.length === 0 ? undefined : { missing, stale };
}

function key(type: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(type) ? type : `'${type}'`;
}

/** Each name `init.ts` imports, with the module it comes from. */
/** Each local name `init.ts` imports, with its module and the name it has there: `Library` → `Actors` of the package. */
function importedNames(source: string): Map<string, { readonly from: string; readonly name: string }> {
  const names = new Map<string, { readonly from: string; readonly name: string }>();
  const content = blankComments(source);
  for (const match of content.matchAll(/import\s+(?:type\s+)?([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/gu)) {
    const [, clause = '', from = ''] = match;
    const named = /\{([\s\S]*)\}/u.exec(clause)?.[1];
    for (const part of named?.split(',') ?? []) {
      const [name = '', alias] = part.trim().replace(/^type\s+/u, '').split(/\s+as\s+/u).map((word) => word.trim());
      const local = alias ?? name;
      if (local !== '') names.set(local, { from, name });
    }
    const defaultName = /^([\p{L}\p{N}_$]+)/u.exec(clause.trim())?.[1];
    if (defaultName !== undefined && !clause.trim().startsWith('{')) names.set(defaultName, { from, name: defaultName });
  }
  return names;
}

/** What `refreshSemanticTypes` found: the file, whether it differed from init.ts, and how. */
export interface SemanticTypesRefresh {
  readonly file: string;
  readonly changed: boolean;
  /** The file was not there: compared with nothing, every actor read as added. */
  readonly created: boolean;
  readonly count: number;
  /** How the file on disk differs from init.ts; undefined when only its form differs, when it agrees, or when it is created. */
  readonly drift?: SemanticTypesDrift;
}

/** Where the generated file lives: next to `init.ts`. */
export function semanticTypesFileOf(initFile: string): string {
  return path.join(path.dirname(initFile), SEMANTIC_TYPES_FILE);
}

/** Writes the generated file next to `init.ts` when it no longer follows it; `dryRun` only compares. */
export function refreshSemanticTypes(initFile: string, dryRun = false): SemanticTypesRefresh {
  const file = semanticTypesFileOf(initFile);
  const initSource = fs.readFileSync(initFile, 'utf8');
  const suiteSources = suiteSourcesAround(initFile);
  const wanted = semanticTypesSource(initSource, suiteSources);
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
  const declared = [...new Set([...actorRegistrations(initSource).map(([type]) => type), ...suiteParameterTypes(suiteSources).keys()])];
  const changed = current !== wanted;
  if (changed && !dryRun) fs.writeFileSync(file, wanted);
  const drift = current === undefined ? undefined : semanticTypesDrift(current, declared);
  return { file, changed, created: current === undefined, count: declared.length, ...(drift === undefined ? {} : { drift }) };
}

/**
 * The generated file, refreshed after a generation wrote `init.ts`: `generate use-case` and `init`
 * leave a project whose callbacks are typed. Reported as one more write.
 */
export function withSemanticTypes<Plan extends { readonly writes: readonly FileWrite[] }>(plan: Plan, initFile: string | undefined): Plan {
  if (initFile === undefined || !fs.existsSync(initFile)) return plan;
  const refresh = refreshSemanticTypes(initFile);
  if (!refresh.changed) return plan;
  return { ...plan, writes: [...plan.writes, { file: refresh.file, content: fs.readFileSync(refresh.file, 'utf8'), created: refresh.created }] };
}

/**
 * The generated file as a plan would leave it, written nowhere: a dry run announces it like the real run does
 *. Computed from the `init.ts` the plan writes, or the one on disk when the plan leaves it alone.
 */
export function withPlannedSemanticTypes<Plan extends { readonly writes: readonly FileWrite[] }>(plan: Plan, initFile: string | undefined): Plan {
  if (initFile === undefined) return plan;
  const plannedInit = plan.writes.find((write) => write.file === initFile)?.content ?? (fs.existsSync(initFile) ? fs.readFileSync(initFile, 'utf8') : undefined);
  if (plannedInit === undefined) return plan;
  const planned = plannedSemanticTypes(initFile, plannedInit);
  if (planned === undefined) return plan;
  return { ...plan, writes: [...plan.writes, { file: planned.file, content: planned.after, created: planned.before === undefined }] };
}

/** The generated file as an `init.ts` about to be written would leave it; undefined when it would not change. */
export function plannedSemanticTypes(initFile: string, plannedInit: string): { readonly file: string; readonly before?: string; readonly after: string } | undefined {
  const file = semanticTypesFileOf(initFile);
  const after = semanticTypesSource(plannedInit, suiteSourcesAround(initFile));
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
  if (before === after) return undefined;
  return { file, after, ...(before === undefined ? {} : { before }) };
}

const SKIPPED = new Set(['node_modules', 'dist', '.git', 'reports', 'coverage']);

/** The suite's sources: the folder holding `semantics/`, where the steps, their parameter types and the infra live. */
function suiteSourcesAround(initFile: string): string[] {
  const root = path.dirname(path.dirname(initFile));
  const sources: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of directoryEntries(dir)) {
      if (entry.kind === 'directory') {
        if (!SKIPPED.has(entry.name) && !entry.name.startsWith('.')) walk(entry.path);
      } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
        const source = fs.readFileSync(entry.path, 'utf8');
        if (source.includes('defineParameterType') || source.includes('messageFactories')) sources.push(source);
      }
    }
  };
  walk(root);
  return sources;
}
