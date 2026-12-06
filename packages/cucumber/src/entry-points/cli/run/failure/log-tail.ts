import fs from 'node:fs';

/** Enough for the sentence that says why (Angular, Docker), few enough not to bury the page. */
const LOG_TAIL_LINES = 15;

const ANSI_ESCAPE = /\u001b\[[0-9;?]*[A-Za-z]/g;
const NPM_SCRIPT_BANNER = /^> \S+@\S+ \S+/;

/**
 * The last lines of a log that say something: blank lines and `npm run`'s banner (`> project@1.0.0 start` and the
 * command under it) take the place of the lines that explain the failure.
 */
export function meaningfulTail(content: string, count: number = LOG_TAIL_LINES): string[] {
  const lines = content.replace(ANSI_ESCAPE, '').split(/\r?\n/);
  const kept: string[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? '';
    if (NPM_SCRIPT_BANNER.test(line)) {
      if (lines[index + 1]?.startsWith('> ')) index++;
      continue;
    }
    if (line.trim() !== '') kept.push(line.trimEnd());
  }
  return kept.slice(-count);
}

/** The meaningful tail of a log file; none when the step wrote no log, or not yet. */
export function logFileTail(file: string | undefined, count: number = LOG_TAIL_LINES): string[] {
  if (file === undefined) return [];
  try {
    return meaningfulTail(fs.readFileSync(file, 'utf8'), count);
  } catch {
    return [];
  }
}
