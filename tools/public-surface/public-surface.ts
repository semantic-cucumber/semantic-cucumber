import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { PUBLISHED_SCHEMA } from '../../packages/cucumber/src/configuration/project/schema/published-schema';
import type { JsonSchema } from '../../packages/cucumber/src/support/json-schema/json-schema';

export type Surface = Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
export const FROZEN_SURFACE_FILE = path.join(HERE, 'surface.json');

// The source each public subpath is built from: the build maps it to dist, which a test cannot wait for.
export const PUBLIC_ENTRIES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  '@semantic-cucumber/system': { '.': 'packages/system/src/index.ts', './adapters': 'packages/system/src/adapters.ts', './internal': 'packages/system/src/internal.ts' },
  '@semantic-cucumber/cucumber': {
    '.': 'packages/cucumber/src/index.ts',
    './front': 'packages/cucumber/src/entry-points/front.ts',
    './execution-report': 'packages/cucumber/src/entry-points/formatters/execution-report.ts',
    './run-summary': 'packages/cucumber/src/entry-points/formatters/run-summary-formatter.ts',
    './lsp-protocol': 'packages/cucumber/src/entry-points/lsp/protocol.ts',
  },
  '@semantic-cucumber/playwright': { '.': 'packages/playwright/src/index.ts' },
  '@semantic-cucumber/otel': { './register': 'packages/otel/src/register.ts' },
  '@semantic-cucumber/replay': { '.': 'packages/replay/src/index.ts', './internal': 'packages/replay/src/internal.ts', './snapshot-restore': 'packages/replay/src/snapshot-restore.ts' },
};

// A configuration key a project writes is promised as a function it calls is.
const PUBLIC_SCHEMAS: Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, JsonSchema>>>>>> = {
  '@semantic-cucumber/cucumber': { './schema.json': { 'semantic-cucumber.json': PUBLISHED_SCHEMA, '--format-options': PUBLISHED_SCHEMA.$defs.reportOptions } },
};

/** The subpaths the frozen surface holds, those of TypeScript modules and those of schemas. */
export function readSubpaths(): Readonly<Record<string, readonly string[]>> {
  return Object.fromEntries(Object.entries(PUBLIC_ENTRIES).map(([name, subpaths]) => [name, [...Object.keys(subpaths), ...Object.keys(PUBLIC_SCHEMAS[name] ?? {})]]));
}

/** The keys a schema accepts, by path, `*` standing for a name the user chooses. */
export function keysOf(schema: JsonSchema, path: readonly string[] = []): readonly string[] {
  const named = Object.entries(schema.properties ?? {}).flatMap(([key, value]) => [[...path, key].join('.'), ...keysOf(value, [...path, key])]);
  return schema.additionalProperties ? [...named, ...keysOf(schema.additionalProperties, [...path, '*'])] : named;
}

function schemaKeysOf(name: string): Readonly<Record<string, readonly string[]>> {
  return Object.fromEntries(
    Object.entries(PUBLIC_SCHEMAS[name] ?? {}).map(([subpath, schemas]) => [subpath, Object.entries(schemas).flatMap(([file, schema]) => keysOf(schema, [file])).sort()]),
  );
}

interface PackageManifest {
  readonly name: string;
  readonly private?: boolean;
  readonly exports?: Readonly<Record<string, unknown>>;
}

export function publishedSubpaths(): Readonly<Record<string, readonly string[]>> {
  const folders = fs.readdirSync(path.join(ROOT, 'packages'), { withFileTypes: true }).filter((entry) => entry.isDirectory());
  const manifests = folders.flatMap((folder) => {
    const file = path.join(ROOT, 'packages', folder.name, 'package.json');
    return fs.existsSync(file) ? [JSON.parse(fs.readFileSync(file, 'utf8')) as PackageManifest] : [];
  });
  return Object.fromEntries(manifests.filter((manifest) => manifest.private !== true).map((manifest) => [manifest.name, Object.keys(manifest.exports ?? {})]));
}

const COMPILER_OPTIONS: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.ReactJSX,
  jsxImportSource: 'preact',
  skipLibCheck: true,
  noEmit: true,
};

// An `export *` the compiler cannot resolve drops its names without an error, and `write` would freeze them away.
function requireResolvedStarExports(source: ts.SourceFile, checker: ts.TypeChecker): void {
  for (const statement of source.statements) {
    if (!ts.isExportDeclaration(statement) || statement.exportClause !== undefined || statement.moduleSpecifier === undefined) continue;
    if (checker.getSymbolAtLocation(statement.moduleSpecifier) === undefined) {
      throw new Error(`${path.relative(ROOT, source.fileName)} re-exports ${statement.moduleSpecifier.getText(source)}, which does not resolve: build it first`);
    }
  }
}

function exportedNamesOf(program: ts.Program, file: string): readonly string[] {
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(file);
  const module = source === undefined ? undefined : checker.getSymbolAtLocation(source);
  if (source === undefined || module === undefined) throw new Error(`no module read at ${path.relative(ROOT, file)}`);
  requireResolvedStarExports(source, checker);
  return checker
    .getExportsOfModule(module)
    .filter((exported) => !isStrippedByTheBuild(exported))
    .flatMap((exported) => [exported.getName(), ...membersOf(exported, checker).map((member) => `${exported.getName()}.${member}`)])
    .sort();
}

// `stripInternal` leaves it out of the published declarations: an entry of the package reads it, a project cannot.
function isStrippedByTheBuild(exported: ts.Symbol): boolean {
  return exported.declarations?.every((declaration) => ts.getJSDocTags(declaration).some((tag) => tag.tagName.text === 'internal')) === true;
}

/** The names a module exports, its objects of functions member by member. */
export function exportedNamesIn(file: string): readonly string[] {
  return exportedNamesOf(ts.createProgram([file], COMPILER_OPTIONS), file);
}

// An object of functions such as `Adapters` is called member by member, and a namespace holds types written the same
// way: removing one is a removal from the surface.
function membersOf(exported: ts.Symbol, checker: ts.TypeChecker): readonly string[] {
  const symbol = exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
  return [...namespaceTypesOf(symbol, checker), ...objectMembersOf(symbol, checker)];
}

function namespaceTypesOf(symbol: ts.Symbol, checker: ts.TypeChecker): readonly string[] {
  if (!(symbol.flags & ts.SymbolFlags.NamespaceModule) || symbol.declarations?.every(ts.isSourceFile)) return [];
  return checker.getExportsOfModule(symbol).map((member) => member.getName());
}

function objectMembersOf(symbol: ts.Symbol, checker: ts.TypeChecker): readonly string[] {
  const declaration = symbol.valueDeclaration;
  if (declaration === undefined || !ts.isVariableDeclaration(declaration) || declaration.getSourceFile().fileName.includes('/node_modules/')) return [];
  const type = checker.getTypeOfSymbolAtLocation(symbol, declaration);
  if (!(type.flags & ts.TypeFlags.Object) || checker.isArrayLikeType(type) || type.getCallSignatures().length > 0 || type.getConstructSignatures().length > 0) return [];
  return type.getProperties().map((property) => property.getName());
}

export function currentSurface(): Surface {
  const files = Object.values(PUBLIC_ENTRIES).flatMap((subpaths) => Object.values(subpaths).map((file) => path.join(ROOT, file)));
  const program = ts.createProgram(files, COMPILER_OPTIONS);
  return Object.fromEntries(
    Object.entries(PUBLIC_ENTRIES).map(([name, subpaths]) => [
      name,
      { ...Object.fromEntries(Object.entries(subpaths).map(([subpath, file]) => [subpath, exportedNamesOf(program, path.join(ROOT, file))])), ...schemaKeysOf(name) },
    ]),
  );
}

export function frozenSurface(): Surface {
  return JSON.parse(fs.readFileSync(FROZEN_SURFACE_FILE, 'utf8')) as Surface;
}

export function writeFrozenSurface(surface: Surface): void {
  fs.writeFileSync(FROZEN_SURFACE_FILE, `${JSON.stringify(surface, null, 1)}\n`);
}

function subpathsOf(...surfaces: readonly Surface[]): readonly (readonly [string, string])[] {
  const pairs = surfaces.flatMap((surface) => Object.entries(surface).flatMap(([name, subpaths]) => Object.keys(subpaths).map((subpath) => [name, subpath] as const)));
  const unique = new Map(pairs.map((pair) => [`${pair[0]} ${pair[1]}`, pair]));
  return [...unique.keys()].sort().map((key) => unique.get(key)!);
}

export function surfaceDepartures(frozen: Surface, current: Surface): string[] {
  return subpathsOf(frozen, current).flatMap(([name, subpath]) => {
    const before = new Set(frozen[name]?.[subpath] ?? []);
    const after = new Set(current[name]?.[subpath] ?? []);
    const added = [...after].filter((exported) => !before.has(exported)).map((exported) => `+ ${name} ${subpath} ${exported}`);
    const removed = [...before].filter((exported) => !after.has(exported)).map((exported) => `- ${name} ${subpath} ${exported}`);
    return [...added, ...removed];
  });
}
