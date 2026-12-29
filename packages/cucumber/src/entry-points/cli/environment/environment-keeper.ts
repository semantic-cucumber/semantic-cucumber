import fs from 'node:fs';
import type { EnvironmentSession, EnvironmentSessionFile } from './environment-session';
import { runEnvCommand, signalProcessTree } from './run-environment';

/** What the watcher reads and does, given: the clock and the processes are the machine's in use, a test's in a test. */
export interface IdleWatch {
  readonly sessions: EnvironmentSessionFile;
  readonly project: string;
  /** The watcher's own pid: a session recorded with another one belongs to another watcher. */
  readonly pid: number;
  readonly idleMs: number;
  now(): number;
  sleep(ms: number): Promise<void>;
  alive(pid: number): boolean;
  stop(session: EnvironmentSession): Promise<unknown>;
}

const POLL_MS = 15_000;

/**
 * Stops the kept environment once no run has used it for `idleMs`, the delay starting again at each run.
 * Leaves without stopping anything when the session is gone or another watcher holds it.
 */
export async function watchIdleEnvironment(watch: IdleWatch): Promise<'stopped' | 'gone'> {
  for (;;) {
    const session = watch.sessions.read();
    if (session === undefined || session.project !== watch.project || session.watcherPid !== watch.pid) return 'gone';
    const inUse = session.runningPid !== undefined && watch.alive(session.runningPid);
    const idleFor = watch.now() - session.lastRunAt;
    if (!inUse && idleFor >= watch.idleMs) {
      await watch.stop(session);
      watch.sessions.clear();
      return 'stopped';
    }
    await watch.sleep(inUse ? POLL_MS : Math.min(POLL_MS, watch.idleMs - idleFor));
  }
}

const STOP_GRACE_MS = 5_000;

/**
 * Stops what a kept environment holds: what `env.start` started, then `env.down`, run where and as the run did. A
 * folder removed since, such as a worktree, has nowhere to run its `down`: refused, it would block every later run.
 */
export async function stopKeptEnvironment(session: EnvironmentSession, logFile?: string): Promise<'stopped' | 'folderGone'> {
  if (session.backgroundPid !== undefined) await stopProcessGroup(session.backgroundPid);
  if (!fs.existsSync(session.project)) return 'folderGone';
  if (session.down !== undefined) await runEnvCommand(session.down, logFile, { cwd: session.project, env: { ...process.env, ...session.variables } });
  return 'stopped';
}

async function stopProcessGroup(pid: number): Promise<void> {
  if (!signalProcessTree(pid, 'SIGTERM')) return;
  const deadline = Date.now() + STOP_GRACE_MS;
  while (Date.now() < deadline && processAlive(pid)) await new Promise((resolve) => setTimeout(resolve, 200));
  if (processAlive(pid)) signalProcessTree(pid, 'SIGKILL');
}

export function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
