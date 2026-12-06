import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crowdedFolders, layerViolations, looseRootFiles } from '../../layer-guard/layer-rules';
import { MAX_FILES_SIDE_BY_SIDE } from '../../layer-guard/layers';
import { rewrittenImports } from './import-rewrite';
import { importedFiles } from '../../source-imports/source-imports';
import { expandedMoves, movesInto } from './move-map';
import { mentionedOldPaths, rewrittenPathLiterals } from './path-literals';
import { PLANS, type PackagePlan } from './plan';
import { projectedPath, testsLeftBehind } from './projection';

const REPOSITORY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const ANNEX = path.join(REPOSITORY, 'docs/evolutions/157-table-des-deplacements.md');
const PATH_SENSITIVE = /__dirname|import\.meta\.url|fileURLToPath|import\(\s*[^'"\s)]/;
const CODE_FILE = /\.(tsx?|mts|cts)$/;
const MENTIONING_FILE = /\.(tsx?|mts|cts|md|json|mjs|js|sh|ya?ml)$/;

function trackedFiles(cwd: string, ...pathspecs: string[]): string[] {
  return execFileSync('git', ['ls-files', '--', ...pathspecs], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\n')
    .filter((file) => file !== '' && fs.existsSync(path.join(cwd, file)));
}

function chosenPlan(): PackagePlan {
  const plan = PLANS[process.argv[3] ?? ''];
  if (plan === undefined) {
    console.error(`Name a plan: ${Object.keys(PLANS).join(', ')}`);
    process.exit(1);
  }
  return plan;
}

const CHOSEN = chosenPlan();
const PACKAGE_ROOT = CHOSEN.packageRoot;
const PACKAGE = path.join(REPOSITORY, PACKAGE_ROOT);

function packageMoves(): { files: string[]; moves: Map<string, string>; problems: string[] } {
  const files = trackedFiles(PACKAGE, 'src', 'test');
  return { files, ...expandedMoves(CHOSEN.plan, files) };
}

function inScope(file: string): boolean {
  return !(CHOSEN.outOfScope ?? []).some((folder) => file.startsWith(`${folder}/`));
}

function sourceImports(files: readonly string[]): { from: string; to: string }[] {
  const existing = new Set(files);
  return files
    .filter((file) => file.startsWith('src/') && CODE_FILE.test(file))
    .flatMap((file) =>
      importedFiles(fs.readFileSync(path.join(PACKAGE, file), 'utf8'), file, (candidate) => existing.has(candidate))
        .filter((imported) => imported.startsWith('src/'))
        .map((imported) => ({ from: file, to: imported })),
    );
}

function withoutSourceRoot(file: string): string {
  return file.slice('src/'.length);
}

function printSection(title: string, lines: readonly string[]): void {
  console.log(`\n${title} (${lines.length})`);
  for (const line of lines) console.log(`  ${line}`);
}

function projectionReport(files: readonly string[], moves: ReadonlyMap<string, string>, problems: readonly string[]): Record<string, string[]> {
  const projectedImports = sourceImports(files).map(({ from, to }) => ({ from: withoutSourceRoot(projectedPath(from, moves)), to: withoutSourceRoot(projectedPath(to, moves)) }));
  const projectedSources = files.filter((file) => file.startsWith('src/') && CODE_FILE.test(file)).map((file) => withoutSourceRoot(projectedPath(file, moves)));
  return {
    'Plan problems': [...problems],
    'Tests left beside no source': testsLeftBehind(files, moves),
    'Files left at the root of src': looseRootFiles(projectedSources),
    'Crowded folders': crowdedFolders(projectedSources.filter(inScope), MAX_FILES_SIDE_BY_SIDE),
    'Layer violations': CHOSEN.layers === undefined ? [] : layerViolations(projectedImports, CHOSEN.layers),
  };
}

function project(): void {
  const { files, moves, problems } = packageMoves();
  console.log(`${moves.size} files moved`);
  for (const [title, lines] of Object.entries(projectionReport(files, moves, problems))) printSection(title, lines);
}

function movesByDestinationFolder(moves: ReadonlyMap<string, string>): Map<string, [string, string][]> {
  const groups = new Map<string, [string, string][]>();
  for (const [from, to] of [...moves].filter(([file]) => file.startsWith('src/')).sort(([, left], [, right]) => left.localeCompare(right))) {
    const folder = path.posix.dirname(to);
    groups.set(folder, [...(groups.get(folder) ?? []), [from, to]]);
  }
  return groups;
}

function table(): void {
  const { files, moves, problems } = packageMoves();
  const report = projectionReport(files, moves, problems);
  const lines = [
    '# 157 — La table des déplacements',
    '',
    '> Générée par `npx tsx tools/codemods/restructure/cli.ts table layers` depuis `tools/codemods/restructure/plan.ts`, qui fait foi : ne pas',
    '> éditer ce fichier, éditer le plan et régénérer. Chemins relatifs à `packages/cucumber/`. Les tests suivent leur',
    `> source (même nom) ; ceux qui ne portent le nom d'aucune source sont placés par le plan. ${moves.size} fichiers déplacés,`,
    `> dont ${[...moves.keys()].filter((file) => file.startsWith('src/')).length} sources.`,
    '',
    '## La projection',
    '',
    'Ce que le garde-fou dirait de l’arbre une fois la table appliquée, sur le code tel qu’il est aujourd’hui.',
    '',
    ...Object.entries(report).flatMap(([title, entries]) => [`### ${title} (${entries.length})`, '', ...(entries.length === 0 ? ['Aucun.'] : entries.map((entry) => `- \`${entry}\``)), '']),
    '## Les déplacements, par dossier de destination',
    '',
    ...[...movesByDestinationFolder(moves)].flatMap(([folder, entries]) => [
      `### \`${folder}/\` (${entries.length})`,
      '',
      ...entries.map(([from, to]) => `- \`${path.posix.basename(to)}\` ← \`${from}\``),
      '',
    ]),
  ];
  fs.writeFileSync(ANNEX, lines.join('\n'));
  console.log(`${path.relative(REPOSITORY, ANNEX)} written: ${moves.size} moves, ${report['Layer violations']?.length ?? 0} layer violations`);
}

function repositoryMoves(moves: ReadonlyMap<string, string>): Map<string, string> {
  return new Map([...moves].map(([from, to]) => [`${PACKAGE_ROOT}/${from}`, `${PACKAGE_ROOT}/${to}`]));
}

function withinPackage(file: string): string | undefined {
  return file.startsWith(`${PACKAGE_ROOT}/`) ? file.slice(PACKAGE_ROOT.length + 1) : undefined;
}

function rewrittenRepositoryFiles(moves: ReadonlyMap<string, string>, packageMovesMap: ReadonlyMap<string, string>): Map<string, string> {
  const tracked = trackedFiles(REPOSITORY);
  const existing = new Set(tracked);
  const rewritten = new Map<string, string>();
  for (const file of tracked.filter((candidate) => CODE_FILE.test(candidate))) {
    const text = fs.readFileSync(path.join(REPOSITORY, file), 'utf8');
    const destination = moves.get(file) ?? file;
    const imports = rewrittenImports(text, { importerBefore: file, importerAfter: destination, fileExists: (candidate) => existing.has(candidate), movedTo: (candidate) => moves.get(candidate) ?? candidate });
    const repositoryLiterals = rewrittenPathLiterals(imports, moves);
    const next = withinPackage(file) === undefined ? repositoryLiterals : rewrittenPathLiterals(repositoryLiterals, packageMovesMap);
    if (next !== text) rewritten.set(destination, next);
  }
  return rewritten;
}

function movedFiles(moves: ReadonlyMap<string, string>): void {
  for (const [from, to] of moves) {
    fs.mkdirSync(path.join(REPOSITORY, path.dirname(to)), { recursive: true });
    execFileSync('git', ['mv', from, to], { cwd: REPOSITORY });
  }
}

function filesToCheckByHand(moves: ReadonlyMap<string, string>, packageMovesMap: ReadonlyMap<string, string>): Record<string, string[]> {
  const pathSensitive = [...moves.values()].filter((file) => CODE_FILE.test(file) && PATH_SENSITIVE.test(fs.readFileSync(path.join(REPOSITORY, file), 'utf8')));
  const mentions = trackedFiles(REPOSITORY)
    .filter((file) => MENTIONING_FILE.test(file) && !file.startsWith('docs/evolutions/'))
    .flatMap((file) => {
      const stale = mentionedOldPaths(fs.readFileSync(path.join(REPOSITORY, file), 'utf8'), packageMovesMap);
      return stale.length === 0 ? [] : [`${file}: ${stale.slice(0, 4).join(', ')}${stale.length > 4 ? ` and ${stale.length - 4} more` : ''}`];
    });
  return { 'Moved files that read a path at run time or import a computed path': pathSensitive, 'Files still naming an old path as text': mentions };
}

function apply(): void {
  const { moves: allMoves, problems } = packageMoves();
  const folders = process.argv.slice(4);
  const packageMovesMap = folders.length === 0 ? allMoves : movesInto(allMoves, folders);
  if (problems.length > 0) {
    printSection('Plan problems, nothing moved', problems);
    process.exit(1);
  }
  const moves = repositoryMoves(packageMovesMap);
  const rewritten = rewrittenRepositoryFiles(moves, packageMovesMap);
  movedFiles(moves);
  for (const [file, text] of rewritten) fs.writeFileSync(path.join(REPOSITORY, file), text);
  console.log(`${moves.size} files moved, ${rewritten.size} files with their imports or paths rewritten`);
  for (const [title, lines] of Object.entries(filesToCheckByHand(moves, packageMovesMap))) printSection(title, lines);
}

const COMMANDS: Record<string, () => void> = { project, table, apply };

const command = COMMANDS[process.argv[2] ?? ''];

if (command === undefined) {
  console.error(`Usage: npx tsx tools/codemods/restructure/cli.ts <${Object.keys(COMMANDS).join('|')}> <${Object.keys(PLANS).join('|')}> [destination folders, for apply]`);
  process.exit(1);
}
command();
