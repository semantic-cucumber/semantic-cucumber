import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** `os.tmpdir()` alone misses `/tmp` on macOS, where it is `/var/folders/…/T`. */
export const MACHINE_TEMPORARY_ROOTS: readonly string[] = [os.tmpdir(), '/tmp', '/private/tmp'];

/**
 * Whether a folder lies in one of these temporary folders: a copy made there for a try is no project of the user.
 */
export function isTemporaryFolder(folder: string, temporaryRoots: readonly string[]): boolean {
  const resolved = resolvedPath(folder);
  return temporaryRoots.map(resolvedPath).some((root) => resolved === root || resolved.startsWith(`${root}${path.sep}`));
}

function resolvedPath(folder: string): string {
  const absolute = path.resolve(folder);
  try {
    return fs.realpathSync(absolute);
  } catch {
    // Not on disk (yet): its nearest existing parent resolved, so a link above it (`/var` on macOS) still counts.
    const parent = path.dirname(absolute);
    return parent === absolute ? absolute : path.join(resolvedPath(parent), path.basename(absolute));
  }
}
