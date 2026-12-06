import fs from 'node:fs';
import path from 'node:path';
import { directoryEntries } from '../../support/directory-entries';

/** Where a project's declarations live, and what they already hold. */
export interface SemanticsLayout {
  readonly semanticsDir: string;
  /** `semantics/init.ts`, absent in a project that has none yet. */
  readonly initFile?: string;
  readonly domains: readonly string[];
  readonly databaseViews: readonly DatabaseView[];
}

export interface DatabaseView {
  /** `orders` for `orders.db.ts`. */
  readonly name: string;
  readonly domain?: string;
  readonly file: string;
}

const SKIPPED = new Set(['node_modules', '.git', 'dist', 'reports', 'coverage']);
const SEARCH_DEPTH = 4;

/**
 * The `semantics/` folder of the project at `root`: the one holding `init.ts`, searched a few
 * levels down so the command works from the repository root as from the tests root. Without
 * one, `<root>/semantics` is where the first generated file starts it.
 */
export function readSemanticsLayout(root: string): SemanticsLayout {
  const found = findInitFiles(root, 0);
  if (found.length > 1) throw new AmbiguousSemanticsError(found.map((file) => path.dirname(file)));

  const initFile = found[0];
  const semanticsDir = initFile === undefined ? path.join(root, 'semantics') : path.dirname(initFile);
  return {
    semanticsDir,
    ...(initFile === undefined ? {} : { initFile }),
    domains: subfolders(path.join(semanticsDir, 'domains')),
    databaseViews: databaseViewsIn(semanticsDir),
  };
}

/** Empty while `init.ts` is not on disk: a plan may name the one it is about to start. */
export function initSourceOf(layout: SemanticsLayout): string {
  return layout.initFile === undefined || !fs.existsSync(layout.initFile) ? '' : fs.readFileSync(layout.initFile, 'utf8');
}

export class AmbiguousSemanticsError extends Error {
  constructor(readonly candidates: readonly string[]) {
    super(`Several semantics/ folders found: ${candidates.join(', ')}. Choose one with --root.`);
  }
}

function findInitFiles(dir: string, depth: number): string[] {
  if (depth > SEARCH_DEPTH || !fs.existsSync(dir)) return [];
  const init = path.join(dir, 'init.ts');
  if (path.basename(dir) === 'semantics' && fs.existsSync(init)) return [init];

  return directoryEntries(dir)
    .filter((entry) => entry.kind === 'directory' && !SKIPPED.has(entry.name) && !entry.name.startsWith('.'))
    .flatMap((entry) => findInitFiles(entry.path, depth + 1));
}

function subfolders(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return directoryEntries(dir)
    .filter((entry) => entry.kind === 'directory')
    .map((entry) => entry.name)
    .sort();
}

function databaseViewsIn(semanticsDir: string): DatabaseView[] {
  const views: DatabaseView[] = [];
  const systemsDir = path.join(semanticsDir, 'systems');
  for (const file of databaseFilesIn(systemsDir)) views.push({ name: viewName(file), file });
  for (const domain of subfolders(path.join(semanticsDir, 'domains'))) {
    for (const file of databaseFilesIn(path.join(semanticsDir, 'domains', domain, 'views'))) {
      views.push({ name: viewName(file), domain, file });
    }
  }
  return views;
}

function databaseFilesIn(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.db.ts'))
    .sort()
    .map((name) => path.join(dir, name));
}

function viewName(file: string): string {
  return path.basename(file, '.db.ts');
}
