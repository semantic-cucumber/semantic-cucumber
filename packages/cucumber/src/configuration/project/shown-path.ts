import os from 'node:os';
import path from 'node:path';

/**
 * A path as the console shows it: read from the current directory when it lies under it, absolute
 * otherwise — `../../../../../../../../private/tmp/x.html` says less than `/private/tmp/x.html`.
 */
export function shownPath(file: string, cwd: string = process.cwd()): string {
  const relative = path.relative(cwd, file);
  return relative === '' || relative.startsWith('..') || path.isAbsolute(relative) ? file : relative;
}

/** A path a written page shows: the home folder as `~`, so that a page passed around names no account of the machine. */
export function pathFromHome(file: string, home: string = os.homedir()): string {
  const relative = path.relative(home, file);
  return relative === '' || relative.startsWith('..') || path.isAbsolute(relative) ? file : `~${path.sep}${relative}`;
}
