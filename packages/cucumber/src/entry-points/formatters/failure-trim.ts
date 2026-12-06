import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * What a failure keeps when `run` prints it: the suite's own steps and frames. Each failure listed seven
 * hooks of the library and as many of its frames, with paths that climbed nine folders up: the line that says
 * what broke was lost among them.
 */

/**
 * A hook belongs in a failure only when it is the failure. Otherwise the passed hooks of the suite itself stand between
 * the scenario's name and its undefined step.
 */
export function isHookShownInFailure(status: string): boolean {
  return status !== 'PASSED' && status !== 'SKIPPED';
}

/** A location as Cucumber or a stack gives it — relative to the cwd, absolute, or a `file:` URL — made absolute. */
function absoluteLocation(location: string, cwd: string): string {
  return location.startsWith('file:') ? fileURLToPath(location) : path.resolve(cwd, location);
}

export function isLibraryLocation(location: string, libraryRoot: string, cwd: string): boolean {
  const absolute = absoluteLocation(location, cwd);
  return absolute === libraryRoot || absolute.startsWith(libraryRoot + path.sep);
}

const FRAME = /^\s+at /;
// `at fn (where:1:2)` or `at where:1:2`; `where` may hold spaces and parentheses of its own.
const FRAME_LOCATION = /\((.+):\d+:\d+\)$|^\s+at (.+):\d+:\d+$/;

function frameLocation(line: string): string | undefined {
  const match = FRAME_LOCATION.exec(line);
  return match?.[1] ?? match?.[2];
}

function isHiddenFrame(line: string, libraryRoot: string, cwd: string): boolean {
  if (!FRAME.test(line)) return false;
  const location = frameLocation(line);
  if (location === undefined) return false;
  return location.startsWith('node:') || isLibraryLocation(location, libraryRoot, cwd);
}

/** The error of a failed step without the library's frames nor Node's, its paths read from the cwd. */
export function trimFailureMessage(message: string, libraryRoot: string, cwd: string): string {
  const prefix = cwd + path.sep;
  return message
    .split('\n')
    .filter((line) => !isHiddenFrame(line, libraryRoot, cwd))
    .map((line) => (FRAME.test(line) ? line.replaceAll(`file://${prefix}`, '').replaceAll(prefix, '') : line))
    .join('\n');
}
