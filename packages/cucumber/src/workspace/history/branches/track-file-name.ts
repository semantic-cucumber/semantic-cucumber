import { createHash } from 'node:crypto';

/** What stands for the runs of a detached HEAD, or of a folder outside a repository. */
export const NO_BRANCH = 'no-branch';

const LONGEST_NAME = 100;

/**
 * A branch or a stack as the name of a file and of an address, never the same for two: `feat/x` and `feat-x`, or two
 * that differ by their case on a disk that ignores it. A name that is safe as it is stays so; `~`, which git refuses
 * in a branch, marks the others.
 */
export function trackFileName(track: string): string {
  const readable = formerTrackFileName(track);
  if (readable === track && track === track.toLowerCase() && track.length <= LONGEST_NAME) return track;
  return `${readable.slice(0, LONGEST_NAME)}~${createHash('sha256').update(track).digest('hex').slice(0, 8)}`;
}

/** The name of a store of format 1, which two branches could share. */
export function formerTrackFileName(track: string): string {
  return track.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+/, '') || NO_BRANCH;
}
