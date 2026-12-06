import fs from 'node:fs';
import path from 'node:path';
import { directoryEntries, type DirectoryEntry } from '../../../support/directory-entries';
import { cucumberConfigurationFile } from '../run/run-loader';

/** A folder holding a Cucumber suite, and how many scenarios files tell so. */
export interface DetectedTestRoot {
  /** Relative to the project, `/`-separated: what the person reads and confirms. */
  readonly dir: string;
  readonly featureFiles: number;
}

const SKIPPED = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', 'reports']);
const SEARCH_DEPTH = 6;

/**
 * The suites of a project, found by their `.feature` files: a file under a `features/` folder
 * belongs to the suite above that folder, any other to the nearest folder above it holding a Cucumber
 * configuration, else to its own folder. Most files first.
 */
export function detectTestRoots(projectRoot: string): DetectedTestRoot[] {
  const counts = new Map<string, number>();
  for (const file of featureFilesIn(projectRoot, 0)) {
    const root = suiteRootOf(projectRoot, path.relative(projectRoot, file).split(path.sep).slice(0, -1));
    counts.set(root, (counts.get(root) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([dir, featureFiles]) => ({ dir, featureFiles }))
    .sort((a, b) => b.featureFiles - a.featureFiles || a.dir.localeCompare(b.dir));
}

/**
 * The suite a `--tests` folder names, by the rule the detection follows: given the `features/` folder, or one inside
 * it, the suite is the folder above — `run` looks for `<root>/features`, and found nothing in a root that was the
 * features folder itself. A folder that holds a `features/` of its own is the suite as given.
 */
export function suiteRootOfGiven(projectRoot: string, given: string): string {
  if (fs.existsSync(path.join(projectRoot, given, 'features'))) return given;
  const parts = given.split(/[\\/]/).filter((part) => part !== '' && part !== '.');
  return parts.includes('features') || configuredSuiteOf(projectRoot, parts) !== undefined ? suiteRootOf(projectRoot, parts) : given;
}

function suiteRootOf(projectRoot: string, folders: readonly string[]): string {
  const features = folders.lastIndexOf('features');
  const suite = features !== -1 ? folders.slice(0, features) : (configuredSuiteOf(projectRoot, folders) ?? folders);
  return suite.length === 0 ? '.' : suite.join('/');
}

// Without a features/ folder, Cucumber finds the scenarios through its configuration: the suite is where that file is.
function configuredSuiteOf(projectRoot: string, folders: readonly string[]): readonly string[] | undefined {
  for (let depth = folders.length; depth >= 0; depth -= 1) {
    const suite = folders.slice(0, depth);
    if (cucumberConfigurationFile(path.join(projectRoot, ...suite)) !== undefined) return suite;
  }
  return undefined;
}

function featureFilesIn(dir: string, depth: number): string[] {
  if (depth > SEARCH_DEPTH) return [];
  let entries: DirectoryEntry[];
  try {
    entries = directoryEntries(dir);
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    if (entry.kind === 'directory') {
      return SKIPPED.has(entry.name) || entry.name.startsWith('.') ? [] : featureFilesIn(entry.path, depth + 1);
    }
    return entry.name.endsWith('.feature') ? [entry.path] : [];
  });
}
