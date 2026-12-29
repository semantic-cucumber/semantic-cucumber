import { ServiceUnavailable } from '../../../support/failures/service-unavailable';
import { EXIT_CODE, type ExitCode } from '../exit-code';
import { spawn, spawnSync, type SpawnOptions } from 'node:child_process';
import fs from 'node:fs';
/**
 * Runs a command to completion (a `docker compose up -d`, a `down`), failing on a non-zero exit. With a log, its
 * output goes there, appended: a build of Docker images printed a hundred lines that buried the run's own.
 * The failure says the command only: the run shows the log's end and its likely cause beside it.
 */
export function runEnvCommand(command: string, logFile?: string, where: { readonly cwd?: string; readonly env?: NodeJS.ProcessEnv } = {}): Promise<void> {
  const log = logFile === undefined ? undefined : fs.openSync(logFile, 'a');
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, { shell: true, windowsHide: true, stdio: log === undefined ? 'inherit' : ['ignore', log, log], env: where.env ?? process.env, ...(where.cwd === undefined ? {} : { cwd: where.cwd }) });
    child.on('error', (error) => reject(new ServiceUnavailable(error.message)));
    child.on('exit', (code) => {
      if (code === 0) return resolve();
      reject(new ServiceUnavailable(`"${command}" failed (code ${code ?? 'unknown'}).`));
    });
  }).finally(() => {
    if (log !== undefined) fs.closeSync(log);
  });
}

/** A command left running for the whole run — a dev server — and stopped with everything it started. */
export interface BackgroundCommand {
  readonly command: string;
  readonly logFile: string;
  /** The root of what it started, which a kept environment stops after the run. */
  readonly pid?: number;
  running(): boolean;
  stop(): Promise<void>;
}

// A dev server shuts down in well under this; past it, it is killed.
const STOP_GRACE_MS = 10_000;

// Measured on Windows: a detached shell has no console, so the application behind it opens its own,
// visible, and its output never reaches the log. A detached node holds the command instead, started plainly: the log
// gets the output, the holder outlives the run for a kept environment, and its tree is what stopping ends.
const WINDOWS_HOLDER =
  "const c = require('node:child_process').spawn(process.argv[1], { shell: true, stdio: 'inherit', windowsHide: true });" +
  "c.on('exit', (code) => process.exit(code ?? 1));";

/** How a background command is spawned: its own process group on POSIX, under a holder on Windows. */
export function backgroundLaunch(
  command: string,
  platform: NodeJS.Platform = process.platform,
): { readonly file: string; readonly args: readonly string[]; readonly options: SpawnOptions } {
  return platform === 'win32'
    ? { file: process.execPath, args: ['-e', WINDOWS_HOLDER, command], options: { detached: true, windowsHide: true } }
    : { file: command, args: [], options: { shell: true, detached: true } };
}

/**
 * Signals a background command and everything it started. Windows has no process groups: `taskkill /T` walks the tree,
 * and always with `/F`, since without it taskkill only asks a window to close and a console server has none — the
 * grace period would only delay the kill. False when nothing was there to signal.
 */
export function signalProcessTree(
  pid: number,
  signal: NodeJS.Signals,
  platform: NodeJS.Platform = process.platform,
  system: { kill(pid: number, signal: NodeJS.Signals): void; taskkill(args: readonly string[]): number | null } = {
    kill: (target, sent) => process.kill(target, sent),
    taskkill: (args) => spawnSync('taskkill', [...args], { stdio: 'ignore', windowsHide: true }).status,
  },
): boolean {
  if (platform === 'win32') return system.taskkill(['/pid', String(pid), '/T', '/F']) === 0;
  try {
    system.kill(-pid, signal);
    return true;
  } catch {
    return false;
  }
}

/**
 * Starts a command that does not return (`ng serve`, `npm start`), so that stopping it also stops what it spawned — a
 * shell, then the server behind it. Its output goes to `logFile`, kept out of the run's console and named when the
 * environment fails to come up.
 */
export function startInBackground(command: string, logFile: string, platform: NodeJS.Platform = process.platform): BackgroundCommand {
  const log = fs.openSync(logFile, 'w');
  const launch = backgroundLaunch(command, platform);
  const child = spawn(launch.file, [...launch.args], { ...launch.options, stdio: ['ignore', log, log], env: process.env });
  let exited = false;
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  child.on('exit', () => {
    exited = true;
    fs.closeSync(log);
  });
  child.on('error', () => {
    exited = true;
  });

  const signalGroup = (signal: NodeJS.Signals): void => {
    if (child.pid !== undefined) signalProcessTree(child.pid, signal, platform);
  };

  return {
    command,
    logFile,
    ...(child.pid === undefined ? {} : { pid: child.pid }),
    running: () => !exited,
    async stop(): Promise<void> {
      if (exited) return;
      signalGroup('SIGTERM');
      const stopped = await Promise.race([exit.then(() => true), new Promise<boolean>((resolve) => setTimeout(() => resolve(false), STOP_GRACE_MS))]);
      if (!stopped) signalGroup('SIGKILL');
    },
  };
}

/**
 * Waits for a URL to answer 2xx, or fails after the timeout. A background command that dies first —
 * a port already taken, a build error — fails at once instead of waiting it out.
 */
export async function waitUntilHealthy(
  url: string,
  timeoutSeconds: number,
  background?: BackgroundCommand,
): Promise<void> {
  const deadline = Date.now() + timeoutSeconds * 1000;
  let lastStatus: number | undefined;
  for (;;) {
    try {
      // A server that accepts and never answers would hold the wait well past the time allowed.
      const response = await fetch(url, { signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())) });
      if (response.ok) return;
      lastStatus = response.status;
    } catch {
      // not reachable yet
    }
    if (background !== undefined && !background.running()) {
      throw new ServiceUnavailable(`"${background.command}" stopped before the environment responded.`);
    }
    if (Date.now() >= deadline) {
      // Something answering, but not 2xx, is not nothing: another process may hold the address.
      const answered = lastStatus === undefined ? '' : ` (last answer: ${lastStatus})`;
      throw new ServiceUnavailable(`Environment still unhealthy after ${timeoutSeconds}s: ${url}${answered}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

/**
 * What the server sends a run its page stops, over the run's IPC channel. On Windows, `kill('SIGINT')` terminates the
 * process on the spot: the run never tore down, its dev server outlived it and answered the next run's health.
 */
export const STOP_MESSAGE = 'semantic-cucumber:stop';

// SIGHUP: the terminal of the run was closed.
const INTERRUPTIONS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/** The process a run lives in, as far as an interruption goes: its signals, and the channel a server may ask it on. */
export interface InterruptedProcess {
  on(event: string, listener: (message: unknown) => void): unknown;
  off(event: string, listener: (message: unknown) => void): unknown;
  readonly channel?: { unref(): unknown } | undefined;
}

/**
 * Tears the environment down when the run is interrupted (Ctrl-C, a CI cancel, the page's Stop). A background command
 * lives in its own process group, or under a detached holder, so Ctrl-C never reaches it, and an interrupted run skips its
 * `finally`: without this, the dev server would outlive the run and hold its port. Returns what
 * removes the handlers once the run has torn down by itself.
 */
export function teardownOnInterrupt(
  teardown: () => Promise<void>,
  exit: (code: ExitCode) => void = (code) => process.exit(code),
  host: InterruptedProcess = process,
  exitCode: () => ExitCode = () => EXIT_CODE.interrupted,
): () => void {
  let tearingDown = false;
  // The same interruption may come twice, npm relaying the signal the terminal already sent: the second one, unheard,
  // would end the process in the middle of its teardown.
  const interrupted = (): void => {
    if (tearingDown) return;
    tearingDown = true;
    // Read now: the run goes on as its environment comes down, and may end meanwhile, well or on what no longer answers.
    const code = exitCode();
    void teardown().finally(() => exit(code));
  };
  const asked = (message: unknown): void => {
    if (message === STOP_MESSAGE) interrupted();
  };
  for (const signal of INTERRUPTIONS) host.on(signal, interrupted);
  if (host.channel !== undefined) {
    host.on('message', asked);
    // A listened channel keeps the process alive: the run must still end when its scenarios do.
    host.channel.unref();
  }
  return () => {
    for (const signal of INTERRUPTIONS) host.off(signal, interrupted);
    host.off('message', asked);
  };
}

export type HealthAddress = 'answering' | 'silent' | 'free';

/** What holds a health address, whatever the status it answers: an application too busy to answer in time holds it still. */
export async function probeHealthAddress(url: string, timeoutMs = 2_000): Promise<HealthAddress> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return 'answering';
  } catch (error) {
    return (error as Error).name === 'TimeoutError' ? 'silent' : 'free';
  }
}

/** Runs `action` once, however many times it is asked: the run and an interruption may both tear down. */
export function once(action: () => Promise<void>): () => Promise<void> {
  let running: Promise<void> | undefined;
  return () => (running ??= action());
}

/** The variable `@semantic-cucumber/otel/register` reads: set, the instrumented service writes its sequence trace there. */
const SEQUENCE_TRACE_VARIABLE = 'SEMANTIC_CUCUMBER_TRACE_FILE';

/**
 * The defaults a project declares: its `env.vars`, and, with a `sequenceTrace`, the variable that switches the
 * instrumentation on — the path as declared, relative to the project, so it holds in a container mounting it too.
 * The service still loads the instrumentation itself (`--import`): only the project knows how it starts.
 */
export function declaredVariables(config: { readonly sequenceTrace?: string; readonly env?: { readonly vars?: Readonly<Record<string, string>> } }): Record<string, string> {
  return { ...(config.sequenceTrace !== undefined ? { [SEQUENCE_TRACE_VARIABLE]: config.sequenceTrace } : {}), ...(config.env?.vars ?? {}) };
}

export interface RunVariables {
  /** What the run sets, in order of precedence already applied. */
  readonly values: Readonly<Record<string, string>>;
  /** The declared defaults an exported variable replaced, to say so once. */
  readonly overridden: readonly string[];
}

/**
 * The variables a run sets: `env.vars` are defaults, an exported variable wins over them,
 * and a stack, chosen on the command line, wins over both. Read against the environment as it was
 * exported, never as a previous run left it: a run started again from the report would otherwise
 * take the last stack for an export.
 */
export function runVariables(
  exported: Readonly<Record<string, string | undefined>>,
  declared: Readonly<Record<string, string>>,
  stack: Readonly<Record<string, string>> = {},
): RunVariables {
  const values: Record<string, string> = {};
  const overridden: string[] = [];
  for (const [name, fallback] of Object.entries(declared)) {
    const fromShell = exported[name];
    if (fromShell !== undefined && fromShell !== fallback) overridden.push(name);
    values[name] = fromShell ?? fallback;
  }
  return { values: { ...values, ...stack }, overridden: overridden.filter((name) => !(name in stack)) };
}
