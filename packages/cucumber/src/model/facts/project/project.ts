import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * The project a report speaks of, for the header subtitle.
 *
 * The corpus points its analysis at a sub-directory (`test/integration`), so the
 * basename of `root` is meaningless. We climb to the nearest `package.json` and
 * read its name — that is what a reader calls the project. Failing that (no
 * manifest above root), we fall back to the basename rather than show nothing.
 */
export function projectNameFrom(root: string): string {
  for (let dir = path.resolve(root); ; ) {
    const manifest = path.join(dir, 'package.json');
    if (fs.existsSync(manifest)) {
      const name = readManifestName(manifest);
      if (name !== null) return name;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return path.basename(path.resolve(root));
    dir = parent;
  }
}

function readManifestName(manifest: string): string | null {
  try {
    const name = JSON.parse(fs.readFileSync(manifest, 'utf8')).name;
    return typeof name === 'string' && name.length > 0 ? name : null;
  } catch {
    return null;
  }
}
