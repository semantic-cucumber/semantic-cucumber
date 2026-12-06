import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import type { MessageKey, Translate } from '../../../i18n';
import type { EnvCommandDependencies } from '../commands/env-command';
import { applicationCodeState } from './environment-identity';
import { processAlive, stopKeptEnvironment, watchIdleEnvironment } from './environment-keeper';
import type { EnvironmentPlan } from './environment-reuse';
import { EnvironmentSessionFile, environmentSessionFile, type EnvironmentSession } from './environment-session';

export const IDLE_MINUTES = 10;
const IDLE_MS = IDLE_MINUTES * 60_000;
const HEALTH_TIMEOUT_MS = 3_000;
// The run writes the session right after starting the watcher: its first reading waits for it.
const WATCHER_FIRST_READ_MS = 2_000;

export function environmentSessions(): EnvironmentSessionFile {
  return new EnvironmentSessionFile(environmentSessionFile({ platform: process.platform, env: process.env, home: os.homedir() }));
}

export function codeStateOf(project: string, outside: readonly string[]): { readonly code?: string } {
  const code = applicationCodeState(project, outside);
  return code === undefined ? {} : { code };
}

/** One look at the environment: its health URL answers 2xx, or, without one, its background process still runs. */
export async function answersHealth(session: EnvironmentSession): Promise<boolean> {
  if (session.backgroundPid !== undefined && !processAlive(session.backgroundPid)) return false;
  if (session.health === undefined) return true;
  try {
    const response = await fetch(session.health, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) });
    return response.ok;
  } catch {
    return false;
  }
}

export interface StartedEnvironment {
  readonly project: string;
  readonly stack: string;
  readonly configuration: string;
  readonly code?: string;
  readonly env: { readonly down?: string; readonly health?: string };
  readonly variables: Readonly<Record<string, string>>;
  readonly backgroundPid?: number;
}

/** Records the environment this run started for the next runs, and the watcher that stops it once idle. */
export function keepEnvironment(sessions: EnvironmentSessionFile, started: StartedEnvironment): void {
  const now = Date.now();
  const composeProject = process.env.COMPOSE_PROJECT_NAME;
  const watcherPid = startWatcher(started.project);
  sessions.write({
    project: started.project,
    stack: started.stack,
    ...(composeProject === undefined ? {} : { composeProject }),
    configuration: started.configuration,
    ...(started.code === undefined ? {} : { code: started.code }),
    startedAt: now,
    lastRunAt: now,
    runningPid: process.pid,
    ...(watcherPid === undefined ? {} : { watcherPid }),
    ...(started.backgroundPid === undefined ? {} : { backgroundPid: started.backgroundPid }),
    ...(started.env.down === undefined ? {} : { down: started.env.down }),
    ...(started.env.health === undefined ? {} : { health: started.env.health }),
    variables: { ...started.variables, ...(composeProject === undefined ? {} : { COMPOSE_PROJECT_NAME: composeProject }) },
  });
}

/** `semantic-cucumber env watch --foreground`, detached in the project's folder, with this command's node and library. */
function startWatcher(project: string): number | undefined {
  const cli = process.argv[1];
  if (cli === undefined) return undefined;
  const child = spawn(process.execPath, [cli, 'env', 'watch', '--foreground'], { cwd: project, detached: true, stdio: 'ignore', env: process.env });
  child.unref();
  return child.pid;
}

/** What `run` says of the environment it reuses, or of the kept one it stopped first. */
export function planLines(plan: EnvironmentPlan, translate: Translate<MessageKey>): string[] {
  if (plan.kind === 'reuse') {
    return [translate('run.envReused', { minutes: Math.max(0, Math.round((Date.now() - plan.session.startedAt) / 60_000)) })];
  }
  return [
    ...(plan.ignoredInCi === true ? [translate('run.reuseEnvIgnoredInCi')] : []),
    ...(plan.stopped === undefined ? [] : [translate(`run.envStopped.${plan.stopped.cause}` as MessageKey, { project: plan.stopped.project })]),
  ];
}

export function environmentCommandDependencies(translate: Translate<MessageKey>): EnvCommandDependencies {
  const sessions = environmentSessions();
  const project = process.cwd();
  return {
    translate,
    sessions,
    project,
    stop: (session) => stopKeptEnvironment(session, environmentLog(sessions)),
    watch: async () => {
      await new Promise((resolve) => setTimeout(resolve, WATCHER_FIRST_READ_MS));
      return watchIdleEnvironment({
        sessions,
        project,
        pid: process.pid,
        idleMs: IDLE_MS,
        now: Date.now,
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        alive: processAlive,
        stop: (session) => stopKeptEnvironment(session, environmentLog(sessions)),
      });
    },
  };
}

/** Docker prints a hundred lines when it stops: kept beside the session, as a run keeps its own. */
function environmentLog(sessions: EnvironmentSessionFile): string {
  return path.join(path.dirname(sessions.file), 'environment.log');
}
