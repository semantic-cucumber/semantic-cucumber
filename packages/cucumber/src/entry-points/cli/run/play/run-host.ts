export interface RunHost {
  readonly cwd: string;
  /** The environment the run reads and sets: `up`, `down` and the suite read their variables there. */
  readonly environment: NodeJS.ProcessEnv;
  /** As the shell exported it, before any run of this process set its own. */
  readonly exportedAtStart: NodeJS.ProcessEnv;
  readonly commandLine: readonly string[];
  readonly pid: number;
  now(): number;
  tell(line: string): void;
}

// Taken once per process: a run started again from the served report shares the process, and its variables.
let exportedAtStart: NodeJS.ProcessEnv | undefined;

export function processHost(): RunHost {
  exportedAtStart ??= { ...process.env };
  return {
    cwd: process.cwd(),
    environment: process.env,
    exportedAtStart,
    commandLine: process.argv.slice(2),
    pid: process.pid,
    now: Date.now,
    tell: (line) => process.stderr.write(`${line}\n`),
  };
}
