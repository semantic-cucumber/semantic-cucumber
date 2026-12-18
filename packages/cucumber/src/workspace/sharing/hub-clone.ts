import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Git } from './git-runner';
import { refusalOf, type HubAccessRefusal } from './hub-refused';

/** What was done in a fresh clone, or why there was no clone to work in. */
export type Cloned<T> = { readonly result: T } | { readonly refusal: HubAccessRefusal; readonly said: string };

/** How much history the clone takes: the last commit is enough to read a repository, a push needs it whole. */
export type CloneDepth = 'last-commit' | 'whole-history';

const SYMBOLIC_LINK_MODE = '120000';

/**
 * Works in a fresh clone of a repository, thrown away after. A repository holding a symbolic link is refused before
 * anything reads it: through a link, a merge would read the machine's own files into the results, or write over them.
 */
export function withFreshClone<T>(url: string, git: Git, depth: CloneDepth, work: (clone: string) => T): Cloned<T> {
  const clone = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-hub-'));
  try {
    const cloned = git(['clone', ...(depth === 'last-commit' ? ['--depth', '1'] : []), '--quiet', '--', url, clone]);
    if (!cloned.ok) return { refusal: refusalOf(cloned.stderr), said: cloned.stderr.trim() };
    if (commitHoldsLinks(clone, git)) return { refusal: 'holds-links', said: '' };
    return { result: work(clone) };
  } finally {
    fs.rmSync(clone, { recursive: true, force: true });
  }
}

function commitHoldsLinks(clone: string, git: Git): boolean {
  return git(['ls-tree', '-r', 'HEAD'], clone)
    .stdout.split('\n')
    .some((entry) => entry.split(' ')[0] === SYMBOLIC_LINK_MODE);
}
