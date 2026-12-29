import path from 'node:path';
import { holdingLock } from '../../support/files/file-lock';

// A dead process gives its lock up at once. A living one keeps it a minute, more than any write takes.
const TIMING = { waitMs: 15_000, staleMs: 60_000 };

export const LOCK_FILE = '.lock';

/** Writes in a folder of a store while no other process does: two runs that end together both keep their point. */
export function writingAlone<Result>(folder: string, write: () => Result): Result {
  return holdingLock(path.join(folder, LOCK_FILE), TIMING, write);
}
