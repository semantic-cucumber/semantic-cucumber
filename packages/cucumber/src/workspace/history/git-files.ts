import fs from 'node:fs';
import path from 'node:path';

// Read from the repository's files, not by running git: a page lists every project, and a git process per project
// made each page slow.

/** The folder holding a repository's HEAD; for a worktree, the one its `.git` file names. None outside a repository. */
export function gitDirectoryOf(folder: string): string | undefined {
  for (let current = path.resolve(folder); ; current = path.dirname(current)) {
    const dotGit = path.join(current, '.git');
    try {
      if (fs.statSync(dotGit).isDirectory()) return dotGit;
      const pointed = /^gitdir: (.+)$/m.exec(fs.readFileSync(dotGit, 'utf8'))?.[1]?.trim();
      if (pointed !== undefined) return path.resolve(current, pointed);
    } catch {
      // No `.git` here: its parent may hold one.
    }
    if (path.dirname(current) === current) return undefined;
  }
}

/** The branch a folder's repository has checked out; none outside a repository or on a detached head. */
export function checkedOutBranchOf(folder: string): string | undefined {
  const gitDirectory = gitDirectoryOf(folder);
  if (gitDirectory === undefined) return undefined;
  return /^ref: refs\/heads\/(.+)$/m.exec(readOrEmpty(path.join(gitDirectory, 'HEAD')))?.[1]?.trim();
}

/** The commit a reference names (`refs/heads/main`), loose or packed; none when the repository has no such reference. */
export function commitOfReference(folder: string, reference: string): string | undefined {
  const gitDirectory = gitDirectoryOf(folder);
  if (gitDirectory === undefined) return undefined;
  const common = commonDirectoryOf(gitDirectory);
  const loose = readOrEmpty(path.join(common, reference)).trim();
  if (/^[0-9a-f]{40,64}$/.test(loose)) return loose;
  const packed = readOrEmpty(path.join(common, 'packed-refs'))
    .split('\n')
    .map((line) => line.split(' '))
    .find(([, name]) => name === reference);
  return packed?.[0];
}

/** The branches a folder's repository knows, its own and its remotes', a remote's named without it; none outside a repository. */
export function knownBranchesOf(folder: string): ReadonlySet<string> | undefined {
  const gitDirectory = gitDirectoryOf(folder);
  if (gitDirectory === undefined) return undefined;
  const common = commonDirectoryOf(gitDirectory);
  const references = [...looseReferencesIn(path.join(common, 'refs'), 'refs'), ...packedReferencesIn(common)];
  return new Set(references.flatMap(branchOfReference));
}

function branchOfReference(reference: string): string[] {
  const own = /^refs\/heads\/(.+)$/.exec(reference)?.[1];
  if (own !== undefined) return [own];
  const remote = /^refs\/remotes\/[^/]+\/(.+)$/.exec(reference)?.[1];
  return remote === undefined || remote === 'HEAD' ? [] : [remote];
}

function looseReferencesIn(folder: string, prefix: string): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const reference = `${prefix}/${entry.name}`;
    return entry.isDirectory() ? looseReferencesIn(path.join(folder, entry.name), reference) : [reference];
  });
}

function packedReferencesIn(common: string): string[] {
  return readOrEmpty(path.join(common, 'packed-refs'))
    .split('\n')
    .flatMap((line) => /^[0-9a-f]{40,64} (refs\/\S+)$/.exec(line)?.slice(1, 2) ?? []);
}

// The branches of a worktree live in the repository it belongs to.
function commonDirectoryOf(gitDirectory: string): string {
  const common = readOrEmpty(path.join(gitDirectory, 'commondir')).trim();
  return common === '' ? gitDirectory : path.resolve(gitDirectory, common);
}

function readOrEmpty(file: string): string {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}
