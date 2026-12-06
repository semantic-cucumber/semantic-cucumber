import type { NodeMajor } from './cells';

/** The newest installed version of each Node major, from version folder names (`v24.11.0`). */
export function newestPerMajor(versions: readonly string[]): Map<number, string> {
  const newest = new Map<number, string>();
  const parts = (version: string): number[] => version.replace(/^v/, '').split('.').map(Number);
  for (const version of versions) {
    const [major] = parts(version);
    if (major === undefined || Number.isNaN(major)) continue;
    const known = newest.get(major);
    if (known === undefined || isNewer(parts(version), parts(known))) newest.set(major, version);
  }
  return newest;
}

function isNewer(candidate: readonly number[], known: readonly number[]): boolean {
  for (let index = 0; index < Math.max(candidate.length, known.length); index += 1) {
    const difference = (candidate[index] ?? 0) - (known[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/** Where a package's manifest says its command lives, relative to the package. */
export function binPathOf(manifest: { bin?: string | Record<string, string> }, command: string): string {
  const { bin } = manifest;
  const path = typeof bin === 'string' ? bin : bin?.[command];
  if (path === undefined) throw new Error(`The package declares no "${command}" command.`);
  return path;
}

export interface MatrixOptions {
  readonly filters: readonly string[];
  readonly work: string | undefined;
  readonly build: boolean;
  /** The driver cells too, against engines in containers. */
  readonly drivers: boolean;
  /** The otel cells too, their service writing to a MySQL in a container. */
  readonly otel: boolean;
  /** The front cells too, each driving Chromium. */
  readonly front: boolean;
}

/** `[cell filters…] [--work <dir>] [--no-build] [--drivers] [--otel] [--front]`. */
export function parseOptions(argv: readonly string[]): MatrixOptions {
  const filters: string[] = [];
  let work: string | undefined;
  let build = true;
  let drivers = false;
  let otel = false;
  let front = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index] ?? '';
    if (argument === '--no-build') build = false;
    else if (argument === '--drivers') drivers = true;
    else if (argument === '--otel') otel = true;
    else if (argument === '--front') front = true;
    else if (argument === '--work') {
      work = argv[index + 1];
      if (work === undefined) throw new Error('--work names a folder.');
      index += 1;
    } else if (argument.startsWith('--')) throw new Error(`Unknown option ${argument}.`);
    else filters.push(argument);
  }
  return { filters, work, build, drivers, otel, front };
}

export type NodeBinaries = ReadonlyMap<NodeMajor | number, string>;

/**
 * The pnpm a cell installs with: the one named by PNPM, else the first of the candidate folders that holds
 * one. A global install may land in a Node's own folder rather than on the PATH.
 */
export function pnpmAmong(named: string | undefined, folders: readonly string[], exists: (file: string) => boolean): string | undefined {
  if (named !== undefined && named !== '') return named;
  return folders.map((folder) => `${folder}/pnpm`).find(exists);
}
