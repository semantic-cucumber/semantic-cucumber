const RESET = '\x1b[0m';

/** The marks the commands already put first on a line: red for what failed, yellow for what asks for a look, cyan for what to do next. */
const COLOURS: ReadonlyMap<string, string> = new Map([
  ['✖', '\x1b[31m'],
  ['✗', '\x1b[31m'],
  ['⚠', '\x1b[33m'],
  ['✔', '\x1b[32m'],
  ['➜', '\x1b[36m'],
]);

/**
 * Each line that opens on a mark, in the mark's colour; the others untouched. The colour follows the mark the
 * message already carries, so that no command has to know whether it writes to a terminal.
 */
export function paintMarks(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      const colour = COLOURS.get(line.trimStart().charAt(0));
      return colour === undefined || line.trim() === '' ? line : `${colour}${line}${RESET}`;
    })
    .join('\n');
}

interface Stream {
  readonly isTTY?: boolean;
  readonly write: (text: string) => unknown;
}

/**
 * The console of the command line: in colour on a terminal, plain in a pipe, a file or CI, where escape codes
 * would be read as text — the page that runs the tests reads a pipe. `NO_COLOR` and `FORCE_COLOR` decide first.
 */
export function terminalConsole(
  stdout: Stream = process.stdout,
  stderr: Stream = process.stderr,
  env: NodeJS.ProcessEnv = process.env,
): { readonly out: (line: string) => void; readonly err: (line: string) => void } {
  const writer = (stream: Stream) => {
    const paint = shouldUseColour(env, stream.isTTY === true);
    return (line: string): void => {
      stream.write(`${paint ? paintMarks(line) : line}\n`);
    };
  };
  return { out: writer(stdout), err: writer(stderr) };
}

/** Honours `NO_COLOR`, and stays plain off a terminal so CI logs carry no escape sequences. */
export function shouldUseColour(env: NodeJS.ProcessEnv, isTTY: boolean): boolean {
  if (env['NO_COLOR'] !== undefined && env['NO_COLOR'] !== '') return false;
  if (env['FORCE_COLOR'] !== undefined && env['FORCE_COLOR'] !== '') return true;
  return isTTY;
}
