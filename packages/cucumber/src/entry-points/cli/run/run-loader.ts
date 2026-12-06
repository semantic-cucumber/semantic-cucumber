import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { packageManifest } from '../../../support/package-manifest';

/** The file names Cucumber reads its configuration from, in the project's directory. */
const CUCUMBER_CONFIGURATION_FILES = ['cucumber.js', 'cucumber.cjs', 'cucumber.mjs', 'cucumber.json', 'cucumber.yaml', 'cucumber.yml'];

/** The Cucumber configuration file in a directory, if any — in the suite's root, it says what the run loads. */
export function cucumberConfigurationFile(directory: string): string | undefined {
  return CUCUMBER_CONFIGURATION_FILES.map((name) => path.join(directory, name)).find((file) => fs.existsSync(file));
}

/**
 * The suite's Cucumber configuration: the tests root first, then each folder up to the project root, where
 * cucumber-js itself reads it. Never past the project (the nearest package.json): a configuration at a monorepo's
 * root describes another suite, and Cucumber would merge its paths and formatters into this run.
 */
export function suiteConfigurationFile(base: string): string | undefined {
  for (const directory of foldersUpToProject(path.resolve(base))) {
    const file = cucumberConfigurationFile(directory);
    if (file !== undefined) return file;
  }
  return undefined;
}

/** From a folder up to its project's root, both included; the folder alone when no package.json is above it. */
function foldersUpToProject(start: string): string[] {
  const folders: string[] = [];
  for (let directory = start; ; directory = path.dirname(directory)) {
    folders.push(directory);
    if (fs.existsSync(path.join(directory, 'package.json'))) return folders;
    if (path.dirname(directory) === directory) return [start];
  }
}

/** The Cucumber profiles `--profile a,b` names; none leaves Cucumber its default profile. */
export function cucumberProfilesOf(value: string | undefined): string[] | undefined {
  return value?.split(',').map((name) => name.trim()).filter((name) => name !== '');
}

/** Profiles live in a configuration file: without one, Cucumber would drop them without a word. */
export function profilesWithoutConfiguration(profiles: readonly string[] | undefined, configurationFile: string | undefined): boolean {
  return profiles !== undefined && profiles.length > 0 && configurationFile === undefined;
}

/** Where a module resolves from the project, or undefined when the project does not have it. */
export function resolveFromProject(directory: string, specifier: string): string | undefined {
  try {
    return createRequire(path.join(directory, 'package.json')).resolve(specifier);
  } catch {
    return undefined;
  }
}

type ExportTarget = string | { readonly [condition: string]: ExportTarget } | null | undefined;

/**
 * Where a module resolves from the project for an `import`, or undefined when the project does not have it.
 * `require.resolve` follows the `require` condition: importing that CommonJS variant breaks packages whose
 * CommonJS entry loads its ES module sibling by a relative path (tsx 4.23.15).
 */
export function resolveImportFromProject(directory: string, specifier: string): string | undefined {
  const [scopeOrName = '', ...rest] = specifier.split('/');
  const packageName = scopeOrName.startsWith('@') ? `${scopeOrName}/${rest.shift() ?? ''}` : scopeOrName;
  const manifestPath = packageManifest(directory, packageName);
  if (manifestPath === undefined) return resolveFromProject(directory, specifier);

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { exports?: Record<string, ExportTarget> };
  const target = importTarget(manifest.exports?.[rest.length === 0 ? '.' : `./${rest.join('/')}`]);
  return target === undefined ? resolveFromProject(directory, specifier) : path.join(path.dirname(manifestPath), target);
}

function importTarget(target: ExportTarget): string | undefined {
  if (typeof target === 'string') return target;
  if (target === null || target === undefined) return undefined;
  for (const condition of ['import', 'node', 'default']) {
    const resolved = importTarget(target[condition]);
    if (resolved !== undefined) return resolved;
  }
  return undefined;
}

/**
 * How the steps load when the project gives Cucumber no configuration of its own: through ts-node's require hook when
 * the project has it, as the corpora always ran, else as ES modules. Never through ts-node for the steps of a
 * `"type": "module"` package: its hook refuses them, and a run on a machine where ts-node merely resolves (a
 * devDependency kept, a global `NODE_PATH`) stopped before its first scenario.
 */
export function stepLoadingOf(facts: { readonly tsNodeResolvable: boolean; readonly stepsInModulePackage: boolean }): 'require' | 'import' {
  return facts.tsNodeResolvable && !facts.stepsInModulePackage ? 'require' : 'import';
}

/** Whether the nearest `package.json` up from a folder declares `"type": "module"`, which makes Node read its files as ES modules. */
export function inModulePackage(directory: string): boolean {
  for (let folder = path.resolve(directory); ; folder = path.dirname(folder)) {
    const manifest = path.join(folder, 'package.json');
    if (fs.existsSync(manifest)) return manifestType(manifest) === 'module';
    if (path.dirname(folder) === folder) return false;
  }
}

function manifestType(manifest: string): unknown {
  try {
    return (JSON.parse(fs.readFileSync(manifest, 'utf8')) as { readonly type?: unknown }).type;
  } catch {
    return undefined;
  }
}

/** What the run must do before loading step definitions written in TypeScript. */
export type TypeScriptPreparation = 'nothing' | 'register-tsx' | 'missing-loader';

/**
 * Step definitions imported as ES modules need a loader hook for TypeScript. The run registers tsx
 * itself when the project has it, so that `semantic-cucumber run` works without the
 * `NODE_OPTIONS="--import tsx"` the project's own scripts pass; required ones (ts-node) and plain
 * JavaScript need nothing. Without tsx, a Node that strips types itself loads them: tsx still comes
 * first, for Node alone resolves no import written without its extension.
 */
export function typeScriptPreparation(facts: {
  readonly importPaths: readonly string[];
  readonly loaderActive: boolean;
  readonly tsxAvailable: boolean;
  readonly nodeStripsTypes: boolean;
}): TypeScriptPreparation {
  const importsTypeScript = facts.importPaths.some((candidate) => /\.[cm]?tsx?$/.test(candidate));
  if (!importsTypeScript || facts.loaderActive) return 'nothing';
  if (facts.tsxAvailable) return 'register-tsx';
  return facts.nodeStripsTypes ? 'nothing' : 'missing-loader';
}

/** Whether this Node loads TypeScript itself: by default from 22.18 and 23.6, behind a flag before. */
export function nodeStripsTypes(features: { readonly typescript?: unknown }): boolean {
  return features.typescript === 'strip' || features.typescript === 'transform';
}

/** Whether a TypeScript loader already hooks this process — passed through `NODE_OPTIONS` or the command line. */
export function typeScriptLoaderActive(nodeOptions: string | undefined, execArgv: readonly string[]): boolean {
  return /--(import|loader|require|experimental-loader)[= ]?\S*(tsx|ts-node)/.test(`${nodeOptions ?? ''} ${execArgv.join(' ')}`);
}

/** The error a run gives when TypeScript steps cannot be loaded: it says what to install. */
export const MISSING_TYPESCRIPT_LOADER =
  'The steps are TypeScript, loaded as ES modules, but no TypeScript loader is available and this Node does not ' +
  'strip types: install tsx in the project (npm i -D tsx), run with NODE_OPTIONS="--import tsx", or use Node 22.18 or later.';

/** The formatter that writes the execution report: the run adds its own. */
const EXECUTION_REPORT_FORMATTER = '@semantic-cucumber/cucumber/execution-report';

/**
 * The file formatters, with only the run's execution report kept. A suite's configuration often
 * declares one already, and Cucumber concatenates formats: both would write and serve a report.
 */
export function withOnlyRunExecutionReport(
  files: Readonly<Record<string, string>>,
  runStream: string,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(files).filter(([output, formatter]) => formatter !== EXECUTION_REPORT_FORMATTER || output === runStream),
  );
}
