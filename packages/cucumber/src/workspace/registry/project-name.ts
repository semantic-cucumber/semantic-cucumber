import fs from 'node:fs';
import path from 'node:path';

/** The `package.json` name before the folder name: a project is cloned under any folder (« integration-tests »). */
export function projectName(root: string, cwd: string = process.cwd()): string {
  for (const dir of [cwd, path.resolve(root)]) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as { name?: unknown };
      if (typeof pkg.name === 'string' && pkg.name.length > 0) return pkg.name;
    } catch {
      /* no readable package.json here: try the next one */
    }
  }
  return path.basename(path.resolve(root));
}
