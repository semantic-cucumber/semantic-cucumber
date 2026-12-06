import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Cell } from './cells';
import { SEQUENCE_TRACE, withServiceOverHttp } from './otel-project';
import { probeSnippet } from './probe';
import { DRIVERS_CHECK, nodeOptionsFor, projectFilesFor, stepsFor, withTwoCopies, type Packs, type Step } from './project';
import { binPathOf, newestPerMajor, pnpmAmong } from './toolchain';
import { judgeCell, judgeControl, skippedCell, type CellVerdict, type StepOutcome } from './verdict';

const root = path.resolve(import.meta.dirname, '../..');
const TEMPLATE = path.join(import.meta.dirname, 'template');
// A front project has no service of its own to test: a page, served apart, that the suite drives.
const FRONT_TEMPLATE = path.join(import.meta.dirname, 'template-front');
const DRIVERS = path.join(import.meta.dirname, 'drivers');
const STEP_TIMEOUT_MS = 5 * 60_000;
// Kafka's client compiles its native binary where none is published for the Node (26): minutes, not seconds.
const INSTALL_TIMEOUT_MS = 20 * 60_000;

/** Every Node installed by nvm, the newest of each major: a cell asks for a major, never a patch. */
export function installedNodes(): Map<number, string> {
  const versions = path.join(process.env['NVM_DIR'] ?? path.join(os.homedir(), '.nvm'), 'versions/node');
  const folders = fs.existsSync(versions) ? fs.readdirSync(versions) : [];
  const newest = newestPerMajor(folders);
  return new Map([...newest].map(([major, version]) => [major, path.join(versions, version, 'bin')]));
}

/** pnpm as named, on the PATH, or in a Node folder of nvm: undefined when none answers. */
export function findPnpm(nodes: ReadonlyMap<number, string>): string | undefined {
  const pathFolders = (process.env['PATH'] ?? '').split(path.delimiter);
  const candidate = pnpmAmong(process.env['PNPM'], [...pathFolders, ...nodes.values()], fs.existsSync);
  if (candidate === undefined) return undefined;
  return spawnSync(candidate, ['--version'], { encoding: 'utf8' }).status === 0 ? candidate : undefined;
}

/** The archives a user would install, built from the sources unless told otherwise. */
export function packLibrary(work: string, build: boolean): Packs {
  const packs = path.join(work, 'packs');
  fs.rmSync(packs, { recursive: true, force: true });
  fs.mkdirSync(packs, { recursive: true });
  const archive = (name: string): string => {
    if (build) execFileSync('npm', ['run', 'build', '-w', `@semantic-cucumber/${name}`], { cwd: root, stdio: 'ignore' });
    const [packed] = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', packs], { cwd: path.join(root, 'packages', name), encoding: 'utf8' })) as { filename: string }[];
    if (packed === undefined) throw new Error(`npm pack wrote no archive for ${name}.`);
    return path.join(packs, packed.filename);
  };
  // system first: cucumber is compiled against its declarations.
  const system = archive('system');
  return { system, cucumber: archive('cucumber'), otel: archive('otel'), playwright: archive('playwright') };
}

function prepareCell(cell: Cell, packs: Packs, directory: string): void {
  fs.rmSync(directory, { recursive: true, force: true });
  fs.cpSync(cell.front === undefined ? TEMPLATE : FRONT_TEMPLATE, directory, { recursive: true });
  for (const file of projectFilesFor(cell, packs)) fs.writeFileSync(path.join(directory, file.path), file.content);
  if (cell.clients !== undefined) fs.copyFileSync(path.join(DRIVERS, DRIVERS_CHECK), path.join(directory, DRIVERS_CHECK));
  const init = path.join(directory, 'test/integration/semantics/init.ts');
  if (cell.control === 'two-copies') fs.writeFileSync(init, withTwoCopies(fs.readFileSync(init, 'utf8')));
  if (cell.otel !== undefined) fs.writeFileSync(init, withServiceOverHttp(fs.readFileSync(init, 'utf8')));
}

/**
 * The PATH that makes the package manager and every child run on the cell's Node. A cell is no project of the
 * user's: its runs stay out of the registry their projects menu lists.
 */
function environmentOn(nodeBin: string, nodeOptions = ''): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: `${nodeBin}${path.delimiter}${process.env['PATH'] ?? ''}`,
    NODE_OPTIONS: nodeOptions,
    FORCE_COLOR: '0',
    NO_COLOR: '1',
    SEMANTIC_CUCUMBER_NO_REGISTRY: '1',
  };
}

function install(cell: Cell, directory: string, nodeBin: string, pnpm: string | undefined): StepOutcome | undefined {
  const [command, args] = cell.packageManager === 'npm' ? [path.join(nodeBin, 'npm'), ['install', '--no-audit', '--no-fund']] : [pnpm ?? 'pnpm', ['install']];
  const result = spawnSync(command, args, { cwd: directory, env: environmentOn(nodeBin), encoding: 'utf8', timeout: INSTALL_TIMEOUT_MS });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  fs.mkdirSync(path.join(path.dirname(path.dirname(directory)), 'logs'), { recursive: true });
  fs.writeFileSync(path.join(path.dirname(path.dirname(directory)), 'logs', `${cell.id}.install.log`), output);
  if (result.status === 0) return undefined;
  return { name: 'install', exitCode: result.status, output };
}

/** Every built entry of every installed copy of the library, pnpm's store and nested installs included. */
function libraryEntries(directory: string): string[] {
  const entries: string[] = [];
  const visit = (folder: string, depth: number): void => {
    if (depth > 8 || !fs.existsSync(folder)) return;
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const child = path.join(folder, entry.name);
      if (entry.name === '@semantic-cucumber' && (entry.isDirectory() || entry.isSymbolicLink())) {
        for (const name of ['system', 'cucumber']) {
          for (const format of ['index.js', 'index.cjs']) {
            const file = path.join(child, name, 'dist', format);
            if (fs.existsSync(file)) entries.push(fs.realpathSync(file));
          }
        }
      } else if (entry.isDirectory()) visit(child, depth + 1);
    }
  };
  visit(path.join(directory, 'node_modules'), 0);
  return [...new Set(entries)];
}

function probe(directory: string): void {
  for (const file of libraryEntries(directory)) {
    const content = fs.readFileSync(file, 'utf8');
    if (!content.includes('compatProbe')) fs.appendFileSync(file, probeSnippet(file));
  }
}

function scriptOf(step: Step, directory: string): string {
  if ('file' in step.bin) return path.join(directory, step.bin.file);
  const packageFolder = path.join(directory, 'node_modules', step.bin.package);
  const manifest = JSON.parse(fs.readFileSync(path.join(packageFolder, 'package.json'), 'utf8')) as { bin?: string | Record<string, string> };
  return path.join(packageFolder, binPathOf(manifest, step.bin.name));
}

function runStep(step: Step, directory: string, nodeBin: string, nodeOptions: string): StepOutcome {
  const result = spawnSync(path.join(nodeBin, 'node'), [scriptOf(step, directory), ...step.args], {
    cwd: directory,
    env: environmentOn(nodeBin, step.nodeOptions ?? nodeOptions),
    encoding: 'utf8',
    timeout: STEP_TIMEOUT_MS,
  });
  return { name: step.name, exitCode: result.status, output: `${result.stdout ?? ''}${result.stderr ?? ''}${result.error === undefined ? '' : `\n${result.error.message}`}` };
}

export function runCell(cell: Cell, packs: Packs, work: string, nodes: ReadonlyMap<number, string>, pnpm: string | undefined): CellVerdict {
  const nodeBin = nodes.get(cell.node);
  if (nodeBin === undefined) return skippedCell(cell.id, `Node ${cell.node} is not installed`);
  if (cell.packageManager === 'pnpm' && pnpm === undefined) return skippedCell(cell.id, 'pnpm is not installed');

  const directory = path.join(work, 'cells', cell.id);
  prepareCell(cell, packs, directory);
  const failedInstall = install(cell, directory, nodeBin, pnpm);
  if (failedInstall !== undefined) return judgeCell(cell.id, [failedInstall]);
  probe(directory);

  const outcomes = stepsFor(cell).map((step) => runStep(step, directory, nodeBin, nodeOptionsFor(cell)));
  if (cell.otel !== undefined) outcomes.push({ ...modelOutcome('sequence', directory), trace: traceOf(directory) });
  if (cell.front !== undefined) outcomes.push(modelOutcome('replay', directory));
  fs.mkdirSync(path.join(work, 'logs'), { recursive: true });
  for (const outcome of outcomes) fs.writeFileSync(path.join(work, 'logs', `${cell.id}.${outcome.name}.log`), outcome.output);
  return cell.control === undefined ? judgeCell(cell.id, outcomes) : judgeControl(cell.id, cell.control, outcomes);
}

/** The model the run wrote, which holds each scenario's sequence and replay; empty when there is none. */
function modelOutcome(name: 'sequence' | 'replay', directory: string): StepOutcome {
  const reports = path.join(directory, 'reports');
  const model = fs.existsSync(reports) ? fs.readdirSync(reports).find((file) => file.endsWith('.model.json')) : undefined;
  return { name, exitCode: 0, output: model === undefined ? '' : fs.readFileSync(path.join(reports, model), 'utf8') };
}

/** The trace the instrumented service wrote; empty when it wrote none. */
function traceOf(directory: string): string {
  const trace = path.join(directory, SEQUENCE_TRACE);
  return fs.existsSync(trace) ? fs.readFileSync(trace, 'utf8') : '';
}

const COMPOSE = path.join(DRIVERS, 'docker-compose.yml');

/** The engines the cells check against, up and healthy before the first cell: all of them unless named. */
export function startEngines(services: readonly string[] = []): void {
  execFileSync('docker', ['compose', '-f', COMPOSE, 'up', '-d', '--wait', ...services], { stdio: 'inherit' });
}

export function stopEngines(): void {
  execFileSync('docker', ['compose', '-f', COMPOSE, 'down', '--volumes'], { stdio: 'inherit' });
}
