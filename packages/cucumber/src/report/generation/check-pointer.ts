import path from 'node:path';
import { RUN_FILE } from '../../configuration/project/reports-layout';

/** Where the end of a run sends for the details of its findings: check, of the folder it was written in, or nowhere. */
export type CheckPointer = { readonly kind: 'check'; readonly reports?: string } | { readonly kind: 'none' };

// check reads one file, the run file of a folder: a run written elsewhere is read through --reports, and one of
// another name cannot be read at all. A folder is written with slashes, which every shell takes, and quoted when it
// holds what a shell would read otherwise, so that the command can be copied as it is.
export function checkPointerOf(runFile: string, suiteRunFile: string, cwd: string, separator: string = path.sep): CheckPointer {
  const paths = separator === '\\' ? path.win32 : path.posix;
  if (paths.basename(runFile) !== RUN_FILE) return { kind: 'none' };
  if (paths.resolve(runFile) === paths.resolve(suiteRunFile)) return { kind: 'check' };
  const folder = (paths.relative(cwd, paths.dirname(runFile)) || '.').split(separator).join('/');
  return { kind: 'check', reports: /^[\w./:-]+$/u.test(folder) ? folder : `"${folder.replace(/["$`\\]/gu, '\\$&')}"` };
}
