import { spawn } from 'node:child_process';
import { linesOf, projectCli } from './delegated-run';
import type { ProjectLaunch } from '../../../workspace/registry/project-launch';

/** Where the rebuilding of a project's past stands, as its page polls it. */
export interface BackfillStatus {
  readonly state: 'idle' | 'running' | 'done' | 'failed';
  readonly done: number;
  readonly total: number;
  /** When it failed, why: the command's first error, or else the last thing it said. */
  readonly reason?: string;
}

/** Starts the project's command, feeding it its output line by line, its errors told apart; answers whether it ended well. */
export type BackfillCommand = (launch: ProjectLaunch, onLine: (line: string, error?: boolean) => void) => Promise<boolean>;

/** Each commit's line starts with its rank, whatever the language: `  12/58  2026-09-14 …`. */
const PROGRESS = /^\s+(\d+)\/(\d+)\s/;

/**
 * The rebuilding of a project's past started from its History panel: the project's own command, in a
 * process of its own — minutes of analysis would hold the server, and the project's copy of the library is the one
 * that knows its code.
 */
export class BackfillJob {
  private current: BackfillStatus = { state: 'idle', done: 0, total: 0 };
  private firstError: string | undefined;
  private lastSaid: string | undefined;

  constructor(
    private readonly launch: ProjectLaunch,
    private readonly command: BackfillCommand = projectBackfill,
  ) {}

  /** Starts it; false when it is already going on. */
  start(): boolean {
    if (this.current.state === 'running') return false;
    this.current = { state: 'running', done: 0, total: 0 };
    this.firstError = undefined;
    this.lastSaid = undefined;
    this.command(this.launch, (line, error) => this.read(line, error === true)).then(
      (ended) => (ended ? (this.current = { ...this.current, state: 'done' }) : this.fail(this.firstError ?? this.lastSaid)),
      (error: unknown) => this.fail(error instanceof Error ? error.message : this.firstError),
    );
    return true;
  }

  status(): BackfillStatus {
    return this.current;
  }

  // An error's first line says what went wrong; those after it tend to say where to look next.
  private read(line: string, error: boolean): void {
    const said = line.trim();
    if (said === '') return;
    const progress = PROGRESS.exec(line);
    if (progress !== null) this.current = { state: 'running', done: Number(progress[1]), total: Number(progress[2]) };
    else if (error) this.firstError ??= said;
    else this.lastSaid = said;
  }

  private fail(reason: string | undefined): void {
    this.current = { ...this.current, state: 'failed', ...(reason !== undefined ? { reason } : {}) };
  }
}

/** `semantic-cucumber history backfill` in the project's folder, with its own node and library. */
const projectBackfill: BackfillCommand = (launch, onLine) =>
  new Promise((resolve, reject) => {
    const child = spawn(launch.node, [projectCli(launch.path), 'history', 'backfill', ...rootOf(launch.runArguments)], {
      cwd: launch.path,
      env: { ...process.env, FORCE_COLOR: undefined, NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const output = linesOf((line) => onLine(line));
    const errors = linesOf((line) => onLine(line, true));
    child.stdout.setEncoding('utf8').on('data', output.push);
    child.stderr.setEncoding('utf8').on('data', errors.push);
    child.on('error', reject);
    child.on('close', (code) => {
      output.flush();
      errors.flush();
      resolve(code === 0);
    });
  });

/** The suite's root among a run's arguments: the one the rebuilding needs; tags or targets narrow a run, not a past. */
function rootOf(runArguments: readonly string[]): string[] {
  const at = runArguments.indexOf('--root');
  return at === -1 || runArguments[at + 1] === undefined ? [] : ['--root', runArguments[at + 1]!];
}
