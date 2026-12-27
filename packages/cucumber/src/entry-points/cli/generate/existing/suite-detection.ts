import fs from 'node:fs';
import path from 'node:path';
import { TYPE_ARGUMENTS } from '../../../../analysis/sources/source-text';
import { directoryEntries, type DirectoryEntry } from '../../../../support/directory-entries';
import { readSuiteVariables, type SuiteVariable } from './connections';
import { configurationFileOf } from './cucumber-configuration';

/**
 * Cucumber's runner, as a command names it: `cucumber-js`, or its script run by node — what a Windows suite writes,
 * since `cmd` cannot prefix a command with `NODE_OPTIONS=…`.
 */
export const CUCUMBER_RUNNER = /\bcucumber-js\b|@cucumber[\\/]+cucumber[\\/]+bin[\\/]+cucumber(?:\.js)?\b/;

/** Where a suite runs Cucumber: an npm script, or a shell script an npm script calls. */
export interface CucumberCommand {
  /** `package.json`, or the shell script, relative to the project. */
  readonly file: string;
  /** The npm script holding it; absent for a shell script. */
  readonly script?: string;
  readonly command: string;
  /** The Cucumber configuration file it reads, relative to the project; absent when it reads none. */
  readonly configurationFile?: string;
}

/** `front` when the suite drives a browser: its `init.ts` is then built on `front()`, not `back()`. */
export type SuiteKind = 'back' | 'front';

/** What `init` reads of a suite before hooking into it — said back to the person, changed only where needed. */
export interface ExistingSuite {
  readonly featureFiles: number;
  readonly kind: SuiteKind;
  /** The folder of the step definitions, relative to the tests root; absent when none was found. */
  readonly stepsDir?: string;
  readonly loader?: 'ts-node' | 'tsx';
  readonly module: 'commonjs' | 'esm';
  readonly commands: readonly CucumberCommand[];
  readonly variables: readonly SuiteVariable[];
  readonly dependencies: readonly string[];
}

interface PackageManifest {
  readonly type?: string;
  readonly scripts?: Readonly<Record<string, string>>;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
}

const SKIPPED = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', 'reports', 'semantics']);

export function detectExistingSuite(projectRoot: string, testsRoot: string): ExistingSuite {
  const manifest = readManifest(projectRoot);
  const dependencies = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });
  const sources = filesUnder(testsRoot, (file) => /\.[cm]?[jt]s$/.test(file));
  const stepsDir = stepsFolder(testsRoot, sources);
  const texts = sources.map((file) => fs.readFileSync(file, 'utf8'));

  return {
    featureFiles: filesUnder(testsRoot, (file) => file.endsWith('.feature')).length,
    kind: texts.some(drivesBrowser) ? 'front' : 'back',
    ...(stepsDir === undefined ? {} : { stepsDir }),
    ...loaderOf(dependencies),
    module: manifest.type === 'module' ? 'esm' : 'commonjs',
    commands: cucumberCommands(projectRoot, manifest),
    variables: readSuiteVariables(texts),
    dependencies,
  };
}

function readManifest(projectRoot: string): PackageManifest {
  try {
    return JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')) as PackageManifest;
  } catch {
    return {};
  }
}

/** A Playwright browser launched or a page opened — not Playwright's `request`, which a back suite may use. */
function drivesBrowser(source: string): boolean {
  return /from\s+['"](?:@playwright\/test|playwright(?:-core)?)['"]/.test(source) && /\b(?:chromium|firefox|webkit)\.launch\b|\.newPage\s*\(/.test(source);
}

function loaderOf(dependencies: readonly string[]): { loader?: 'ts-node' | 'tsx' } {
  if (dependencies.includes('ts-node')) return { loader: 'ts-node' };
  return dependencies.includes('tsx') ? { loader: 'tsx' } : {};
}

/** The Cucumber commands of the project, read from its `package.json` and the shell scripts it calls. */
export function projectCucumberCommands(projectRoot: string): CucumberCommand[] {
  return cucumberCommands(projectRoot, readManifest(projectRoot));
}

/** The npm scripts running `cucumber-js`, and the shell scripts an npm script calls that do. */
function cucumberCommands(projectRoot: string, manifest: PackageManifest): CucumberCommand[] {
  const commands: CucumberCommand[] = [];
  for (const [script, command] of Object.entries(manifest.scripts ?? {})) {
    if (CUCUMBER_RUNNER.test(command)) commands.push(cucumberCommand(projectRoot, { file: 'package.json', script, command }));
    for (const shell of shellScriptsIn(command)) {
      const file = path.join(projectRoot, shell);
      if (!fs.existsSync(file) || commands.some((known) => known.file === shell)) continue;
      for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        if (CUCUMBER_RUNNER.test(line) && !isComment(line)) commands.push(cucumberCommand(projectRoot, { file: shell, command: line }));
      }
    }
  }
  return commands;
}

/** A script's header often tells it runs `cucumber-js`: patching that line would change nothing that runs. */
function isComment(line: string): boolean {
  return /^\s*#/.test(line);
}

function cucumberCommand(projectRoot: string, found: CucumberCommand): CucumberCommand {
  const configurationFile = configurationFileOf(projectRoot, found.command);
  return configurationFile === undefined ? found : { ...found, configurationFile };
}

function shellScriptsIn(command: string): string[] {
  return [...command.matchAll(/(?:^|\s|&&|;)(?:bash\s+|sh\s+)?(\.?\/?[\w./-]+\.sh)\b/g)].map((match) =>
    path.posix.normalize(match[1] ?? ''),
  );
}

const STEP_DEFINITION = new RegExp(String.raw`\b(?:Given|When|Then)${TYPE_ARGUMENTS}\s*\(`);

/** The folder holding the most step definitions — `Given(`/`When(`/`Then(` calls. */
function stepsFolder(testsRoot: string, sources: readonly string[]): string | undefined {
  const counts = new Map<string, number>();
  for (const file of sources) {
    if (!STEP_DEFINITION.test(fs.readFileSync(file, 'utf8'))) continue;
    const folder = path.relative(testsRoot, path.dirname(file)).split(path.sep)[0] ?? '.';
    counts.set(folder, (counts.get(folder) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function filesUnder(dir: string, keep: (file: string) => boolean): string[] {
  let entries: DirectoryEntry[];
  try {
    entries = directoryEntries(dir);
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    if (entry.kind === 'directory') return SKIPPED.has(entry.name) || entry.name.startsWith('.') ? [] : filesUnder(entry.path, keep);
    return keep(entry.path) ? [entry.path] : [];
  });
}
