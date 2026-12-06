import type { GitRun } from './git-run';

/**
 * When a branch left `base`: the date of their merge base, as git tells it. None for a track that is no branch of
 * this repository — a CI's `preprod`, a branch deleted since — whose curve then starts at its first point.
 */
export function forkOf(git: GitRun, track: string, base: string): string | undefined {
  const branch = refOf(git, track);
  const trunk = refOf(git, base);
  if (branch === undefined || trunk === undefined) return undefined;
  const commit = git(['merge-base', trunk, branch])?.trim();
  if (!commit) return undefined;
  const date = git(['show', '-s', '--format=%cI', commit])?.trim();
  const at = date ? Date.parse(date) : Number.NaN;
  return Number.isNaN(at) ? undefined : new Date(at).toISOString();
}

/** The branch as checked out here, else as last fetched from `origin`. */
function refOf(git: GitRun, name: string): string | undefined {
  return [`refs/heads/${name}`, `refs/remotes/origin/${name}`].find((ref) => git(['rev-parse', '--verify', '--quiet', ref])?.trim());
}
