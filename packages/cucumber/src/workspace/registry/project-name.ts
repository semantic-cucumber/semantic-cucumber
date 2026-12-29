import fs from 'node:fs';
import path from 'node:path';
import { CONFIGURATION_FILE } from '../../configuration/project/schema/configuration-file';

/**
 * The `package.json` name before the folder name: a project is cloned under any folder (« integration-tests »). A suite
 * `--root` reaches from another project is its own: the package the command runs in names that other one.
 */
export function projectName(root: string, cwd: string = process.cwd()): string {
  const suite = path.resolve(root);
  const folder = projectFolderOf(suite, cwd);
  for (const dir of folder === cwd ? [cwd, suite] : [folder]) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')) as { name?: unknown };
      if (typeof pkg.name === 'string' && pkg.name.length > 0) return pkg.name;
    } catch {
      /* no readable package.json here: try the next one */
    }
  }
  return path.basename(folder === cwd ? suite : folder);
}

/**
 * The folder of the project a suite belongs to: the one it is worked from, else, reached by `--root` from another
 * project, the nearest above it that holds a package or a configuration, never one the two projects share.
 */
export function projectFolderOf(root: string, cwd: string = process.cwd()): string {
  const suite = path.resolve(root);
  if (isInside(cwd, suite)) return cwd;
  for (let dir = suite; !isInside(dir, cwd); dir = path.dirname(dir)) {
    if (['package.json', CONFIGURATION_FILE].some((file) => fs.existsSync(path.join(dir, file)))) return dir;
  }
  return suite;
}

/** Whether a suite is worked from this folder, below it or in it. */
export function isInside(folder: string, suite: string): boolean {
  const fromFolder = path.relative(folder, suite);
  return !fromFolder.startsWith('..') && !path.isAbsolute(fromFolder);
}
