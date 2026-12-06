import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Whether this machine lets the tests create symbolic links: Windows refuses them (EPERM) outside Developer Mode or an
 * elevated shell, which says nothing about the library.
 */
export const canSymlink: boolean = (() => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-symlink-probe-'));
  try {
    fs.symlinkSync(folder, path.join(folder, 'link'));
    return true;
  } catch {
    return false;
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
})();
