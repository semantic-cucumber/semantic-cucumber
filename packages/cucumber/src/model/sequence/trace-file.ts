import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sequenceStartOf } from '@semantic-cucumber/sequence-format';
import type { WithoutMachineFolders } from '../../support/text/machine-folders';
import { linesOfFile } from './file-lines';
import { publishedTraceLine } from './published-span';
import { traceToJoin } from './sequence-diagnosis-reader';

/**
 * The service may be up before the run, its start already written: only that line outlives the spans of past runs.
 * Emptied in place, never replaced, since the service may hold the very file.
 */
export function emptyTraceKeepingLastStart(file: string): void {
  if (!fs.existsSync(file)) return;
  // Opened to be written first: the error of a read names no file, so nothing could say which one cannot be used.
  fs.closeSync(fs.openSync(file, 'r+'));
  let lastStart: string | undefined;
  for (const line of linesOfFile(file)) if (sequenceStartOf(line) !== undefined) lastStart = line;
  fs.truncateSync(file, 0);
  if (lastStart !== undefined) fs.appendFileSync(file, `${lastStart}\n`);
}

/**
 * The trace masked as the run publishes its facts, once read: it sits in the reports a CI keeps. Masked aside first,
 * then written back into the same file, which the service may hold; left untouched when no line holds a secret. A
 * line the service appends while the trace is written back may be lost, as when it is emptied before a run.
 */
export function maskTraceInPlace(file: string, withoutFolders: WithoutMachineFolders): { readonly unmaskedBecause?: string } {
  let aside: string | undefined;
  try {
    aside = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-trace-'));
    const masked = path.join(aside, 'sequence.ndjson');
    if (!wroteMaskedCopy(file, masked, withoutFolders)) return {};
    fs.truncateSync(file, 0);
    writeLines(file, linesOfFile(masked));
    return {};
  } catch (error) {
    // The run is the part that cannot be played again: a trace it cannot rewrite is said, never thrown.
    return { unmaskedBecause: error instanceof Error ? error.message : String(error) };
  } finally {
    if (aside !== undefined) fs.rmSync(aside, { recursive: true, force: true });
  }
}

/** Whether a line of the trace held a secret or a folder of the machine: when none did, the trace is left as the service wrote it. */
function wroteMaskedCopy(file: string, copy: string, withoutFolders: WithoutMachineFolders): boolean {
  let masked = false;
  const descriptor = fs.openSync(copy, 'a');
  try {
    for (const line of linesOfFile(file)) {
      const published = publishedTraceLine(line, withoutFolders);
      masked ||= published !== line;
      fs.writeSync(descriptor, `${published}\n`);
    }
  } finally {
    fs.closeSync(descriptor);
  }
  return masked;
}

function writeLines(file: string, lines: Iterable<string>): void {
  const descriptor = fs.openSync(file, 'a');
  try {
    for (const line of lines) fs.writeSync(descriptor, `${line}\n`);
  } finally {
    fs.closeSync(descriptor);
  }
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
