import fs from 'node:fs';
import path from 'node:path';
import { directoryEntries } from '../../support/directory-entries';

/** Where the analysis reads the project: the disk, or an editor's text over it. */
export interface ProjectSources {
  read(file: string): string;
  isFile(file: string): boolean;
  /** The files under a directory whose name `keep` accepts, in a stable order, dependencies and build output left out. */
  list(directory: string, keep: (name: string) => boolean): string[];
}

const SKIPPED = new Set(['node_modules', '.git', 'dist', 'build', 'coverage']);

export const diskSources: ProjectSources = {
  read: (file) => fs.readFileSync(file, 'utf8'),
  isFile: (file) => fs.existsSync(file) && fs.statSync(file).isFile(),
  list: walk,
};

/** The documents an editor holds open, read before the disk; one never saved is listed with its directory. */
export function editorSources(base: ProjectSources, documents: ReadonlyMap<string, string>): ProjectSources {
  return {
    read: (file) => documents.get(file) ?? base.read(file),
    isFile: (file) => documents.has(file) || base.isFile(file),
    list: (directory, keep) => {
      const listed = base.list(directory, keep);
      const unsaved = [...documents.keys()].filter((file) => !listed.includes(file) && keep(path.basename(file)) && listedUnder(directory, file));
      return unsaved.length === 0 ? listed : [...listed, ...unsaved].sort(inWalkOrder);
    },
  };
}

function listedUnder(directory: string, file: string): boolean {
  const relative = path.relative(directory, file);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative) && !relative.split(path.sep).some((part) => SKIPPED.has(part));
}

function inWalkOrder(left: string, right: string): number {
  const leftParts = left.split(path.sep);
  const rightParts = right.split(path.sep);
  for (let index = 0; index < Math.min(leftParts.length, rightParts.length); index++) {
    const order = (leftParts[index] ?? '').localeCompare(rightParts[index] ?? '');
    if (order !== 0) return order;
  }
  return leftParts.length - rightParts.length;
}

function walk(root: string, keep: (name: string) => boolean): string[] {
  if (!fs.existsSync(root)) return [];

  const found: string[] = [];
  const visit = (directory: string): void => {
    for (const entry of directoryEntries(directory)) {
      if (entry.kind === 'directory') {
        if (!SKIPPED.has(entry.name)) visit(entry.path);
      } else if (keep(entry.name)) {
        found.push(entry.path);
      }
    }
  };

  visit(root);
  return found;
}

/** The text of a file, nothing when there is no such file. */
export function whenAFile(sources: ProjectSources): (file: string) => string | undefined {
  return (file) => (sources.isFile(file) ? sources.read(file) : undefined);
}
