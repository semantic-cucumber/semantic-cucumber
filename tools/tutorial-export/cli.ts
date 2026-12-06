import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { appManifest, appOf, sharedModulesImportedBy, storefrontPageForReaders, TUTORIALS, type Tutorial, withLibraryVersion } from './tutorial-files';

const root = path.resolve(import.meta.dirname, '../..');
const bench = path.join(root, 'apps/demo-shop');
const tutorials = path.join(bench, 'tutorials');

const LEFT_BEHIND = new Set(['node_modules', 'reports', 'dist', '.DS_Store']);

/** The bench each solution is copied from: it plays the tutorial's suite against the bench's own application. */
const SOLUTION_BENCHES: Partial<Record<Tutorial, string>> = { 'start-from-scratch': 'get-started', 'test-a-front': 'get-started-front' };

/**
 * Exports the repositories of the site's tutorials, one folder each, `main` their start and `solution` their end:
 *   npx tsx tools/tutorial-export/cli.ts <folder> <lib version>
 * The monorepo stays the source; each export rewrites the files whole and remakes `solution` on top of `main`.
 */
function main([target, version]: string[]): void {
  if (target === undefined || version === undefined) throw new Error('Usage: tutorial-export <folder> <lib version, e.g. 0.1.0-alpha.1>');
  for (const tutorial of TUTORIALS) {
    const repository = path.resolve(target, `semantic-cucumber-${tutorial}`);
    exportTutorial(tutorial, repository, version);
    console.log(`${tutorial} exported to ${repository}.`);
  }
}

function exportTutorial(tutorial: Tutorial, repository: string, version: string): void {
  prepareRepository(repository);
  clearExceptGit(repository);
  writeStart(tutorial, repository);
  commitAll(repository, `The start of the tutorial, exported from semantic-cucumber ${sourceRevision()}`);

  git(repository, 'checkout', '-q', '-B', 'solution', 'main');
  writeSolution(tutorial, repository, version);
  commitAll(repository, 'The tutorial, done');
  git(repository, 'checkout', '-q', 'main');
}

function prepareRepository(repository: string): void {
  if (fs.existsSync(path.join(repository, '.git'))) {
    git(repository, 'checkout', '-q', 'main');
    return;
  }
  fs.mkdirSync(repository, { recursive: true });
  git(repository, 'init', '-q', '-b', 'main');
}

function writeStart(tutorial: Tutorial, repository: string): void {
  if (appOf(tutorial) === 'storefront') writeStorefront(path.join(repository, 'app'));
  else writeOrders(repository);
  copyTree(path.join(tutorials, tutorial, 'start'), repository);
}

function writeOrders(repository: string): void {
  copyTree(path.join(tutorials, 'common'), repository);
  writeApp(path.join(repository, 'app'));
  // At the root, where run looks for a route inventory: without it, every run warns that route coverage is unavailable.
  copyFile(path.join(bench, 'orders/openapi.json'), path.join(repository, 'openapi.json'));
}

// The vanilla storefront and the common folder it imports, side by side as in the bench: its relative imports hold.
function writeStorefront(app: string): void {
  for (const folder of ['vanilla', 'common']) {
    copyTree(path.join(bench, 'storefront', folder), path.join(app, folder), (file) => path.basename(file) !== 'package.json');
  }
  const page = path.join(app, 'vanilla', 'index.html');
  fs.writeFileSync(page, storefrontPageForReaders(fs.readFileSync(page, 'utf8')));
}

function writeApp(app: string): void {
  const serviceSources = filesUnder(path.join(bench, 'orders/src'));
  copyTree(path.join(bench, 'orders/src'), path.join(app, 'orders/src'));
  for (const module of sharedModulesImportedBy(serviceSources.map((file) => fs.readFileSync(file, 'utf8')))) {
    copyFile(path.join(bench, 'shared/src', module), path.join(app, 'shared/src', module));
  }
  copyFile(path.join(bench, 'mysql/init.sql'), path.join(app, 'mysql/init.sql'));
  copyFile(path.join(bench, 'Dockerfile'), path.join(app, 'Dockerfile'));
  writeJson(path.join(app, 'orders/package.json'), appManifest(readJson(path.join(bench, 'orders/package.json'))));
}

function writeSolution(tutorial: Tutorial, repository: string, version: string): void {
  const solutionBench = SOLUTION_BENCHES[tutorial];
  if (solutionBench !== undefined) {
    const source = path.join(bench, solutionBench);
    // The repository's tokens.ts signs on its own; the bench's borrows the shop's code.
    const keep = (file: string) => file !== path.join(source, 'semantics/tokens.ts');
    // The manifest and the tsconfig are the tutorial's own, written for its repository.
    for (const entry of fs.readdirSync(source).filter((name) => !['package.json', 'tsconfig.json'].includes(name))) {
      copyTree(path.join(source, entry), path.join(repository, entry), keep);
    }
  }
  copyTree(path.join(tutorials, tutorial, 'solution'), repository);
  const manifest = path.join(repository, 'package.json');
  writeJson(manifest, withLibraryVersion(readJson(manifest), version));
}

function clearExceptGit(repository: string): void {
  for (const entry of fs.readdirSync(repository)) if (entry !== '.git') fs.rmSync(path.join(repository, entry), { recursive: true, force: true });
}

function copyTree(source: string, target: string, keep: (file: string) => boolean = () => true): void {
  fs.cpSync(source, target, { recursive: true, filter: (file) => !LEFT_BEHIND.has(path.basename(file)) && keep(file) });
}

function copyFile(source: string, target: string): void {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
}

function filesUnder(folder: string): string[] {
  return fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name));
}

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function writeJson(file: string, value: unknown): void {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function commitAll(repository: string, message: string): void {
  git(repository, 'add', '-A');
  if (git(repository, 'status', '--porcelain') !== '') git(repository, 'commit', '-q', '-m', message);
}

function sourceRevision(): string {
  return git(root, 'rev-parse', '--short', 'HEAD');
}

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

main(process.argv.slice(2));
