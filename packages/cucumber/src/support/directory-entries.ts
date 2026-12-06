import fs from 'node:fs';
import path from 'node:path';

export interface DirectoryEntry {
  readonly name: string;
  /** Under the directory listed, a link's own path: a scenario's key and its domain are read from where the suite sees it. */
  readonly path: string;
  readonly kind: 'directory' | 'file';
}

/**
 * The directories and files of a directory, in name order. A symbolic link is read as what it points to, as Cucumber
 * reads it: a monorepo that shares steps through links is played whole, and the analysis must see it whole too.
 */
export function directoryEntries(directory: string): DirectoryEntry[] {
  return fs
    .readdirSync(directory, { withFileTypes: true })
    .sort((left, right) => left.name.localeCompare(right.name))
    .flatMap((entry) => {
      const full = path.join(directory, entry.name);
      const kind = entry.isSymbolicLink() ? linkedKindOf(full, directory) : kindOf(entry);
      return kind === undefined ? [] : [{ name: entry.name, path: full, kind }];
    });
}

function kindOf(entry: fs.Dirent | fs.Stats): DirectoryEntry['kind'] | undefined {
  if (entry.isDirectory()) return 'directory';
  return entry.isFile() ? 'file' : undefined;
}

function linkedKindOf(link: string, directory: string): DirectoryEntry['kind'] | undefined {
  let target: string;
  try {
    target = fs.realpathSync(link);
  } catch {
    return undefined;
  }
  const kind = kindOf(fs.statSync(target));
  return kind === 'directory' && isAncestorOrSelf(target, fs.realpathSync(directory)) ? undefined : kind;
}

function isAncestorOrSelf(candidate: string, directory: string): boolean {
  const relative = path.relative(candidate, directory);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}
