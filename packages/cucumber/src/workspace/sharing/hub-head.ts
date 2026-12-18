import type { Git } from './git-runner';

/** The commit a clone stands on; none in an empty repository. */
export function headOf(clone: string, git: Git): string | undefined {
  const head = git(['rev-parse', '--verify', '--quiet', 'HEAD'], clone);
  return head.ok && head.stdout.trim() !== '' ? head.stdout.trim() : undefined;
}

/**
 * The commit a repository's default branch stands on, read without downloading anything; none in an empty
 * repository, or one git cannot reach — a page that asks only says nothing then.
 */
export function remoteHead(url: string, git: Git): string | undefined {
  const listed = git(['ls-remote', '--', url, 'HEAD']);
  if (!listed.ok) return undefined;
  return listed.stdout.trim().split(/\s+/)[0] || undefined;
}
