import fs from 'node:fs';
import path from 'node:path';
import { sequenceStartOf } from '@semantic-cucumber/sequence-format';
import { linesOfFile } from './file-lines';
import { traceToJoin } from './sequence-diagnosis-reader';

/**
 * The service may be up before the run, its start already written: only that line outlives the spans of past runs.
 * Emptied in place, never replaced, since the service may hold the very file.
 */
export function emptyTraceKeepingLastStart(file: string): void {
  if (!fs.existsSync(file)) return;
  let lastStart: string | undefined;
  for (const line of linesOfFile(file)) if (sequenceStartOf(line) !== undefined) lastStart = line;
  fs.truncateSync(file, 0);
  if (lastStart !== undefined) fs.appendFileSync(file, `${lastStart}\n`);
}

/**
 * A suite played by `cucumber-js` empties its trace as `semantic-cucumber run` does, or it grows with every run. Never
 * for a dry run, which plays nothing and may run beside a real run whose spans are being written.
 */
export function emptyTraceBeforeRun(given: string | undefined, projectPath: string, argv: readonly string[]): void {
  if (argv.includes('--dry-run')) return;
  const trace = traceToJoin(given, projectPath);
  if (trace !== undefined) emptyTraceKeepingLastStart(path.resolve(projectPath, trace));
}
