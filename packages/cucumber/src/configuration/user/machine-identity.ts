import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { holdingLock, type LockTiming } from '../../support/files/file-lock';
import { replaceFile } from '../../support/files/replaced-file';

const TIMING: LockTiming = { waitMs: 10_000, staleMs: 30_000 };
const MACHINE_ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;

/**
 * What tells the runs of this machine from those of another, drawn once and kept beside the registry of its projects.
 * Never its host name, which macOS changes with the network it joins, and which often names its user.
 */
export function machineIdIn(stateFolder: string): string {
  const file = path.join(stateFolder, 'machine-id');
  return (
    keptIn(file) ??
    holdingLock(`${file}.lock`, TIMING, () => {
      const drawn = keptIn(file) ?? randomUUID();
      replaceFile(file, `${drawn}\n`);
      return drawn;
    })
  );
}

function keptIn(file: string): string | undefined {
  try {
    const kept = fs.readFileSync(file, 'utf8').trim();
    return MACHINE_ID.test(kept) ? kept : undefined;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}
