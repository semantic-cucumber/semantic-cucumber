import fs from 'node:fs';
import path from 'node:path';
import { registryFile, type UserMachine } from '../../../configuration/user/registry-location';

/**
 * The environment a `run --reuse-env` left standing: what identifies it, so that a later run reuses only the
 * right one, and what stops it. One at a time on the machine: two projects would fight over their ports.
 */
export interface EnvironmentSession {
  readonly project: string;
  readonly stack: string;
  /** Absent when a compose file names its project itself. */
  readonly composeProject?: string;
  readonly configuration: string;
  /** Absent outside git: nothing then says the application is the same. */
  readonly code?: string;
  readonly startedAt: number;
  readonly lastRunAt: number;
  /** The run using it now: never stopped under it. */
  readonly runningPid?: number;
  readonly watcherPid?: number;
  /** The process group of `env.start`, stopped with the environment. */
  readonly backgroundPid?: number;
  readonly down?: string;
  readonly health?: string;
  /** What `env.down` needs: the stack's variables, the compose project. */
  readonly variables: Readonly<Record<string, string>>;
}

/** What a run asks for. */
export interface WantedEnvironment {
  readonly project: string;
  readonly stack: string;
  readonly configuration: string;
  readonly code?: string;
  readonly fresh: boolean;
}

export type RestartCause = 'otherProject' | 'fresh' | 'otherStack' | 'configuration' | 'code' | 'untracked' | 'unhealthy';

export type ReuseVerdict = { readonly kind: 'reuse' } | { readonly kind: 'restart'; readonly cause: RestartCause };

/** Reused only when everything says it is the environment this run would start; otherwise, why not. */
export function reuseVerdict(session: EnvironmentSession, wanted: WantedEnvironment, healthy: boolean): ReuseVerdict {
  const cause = restartCause(session, wanted, healthy);
  return cause === undefined ? { kind: 'reuse' } : { kind: 'restart', cause };
}

function restartCause(session: EnvironmentSession, wanted: WantedEnvironment, healthy: boolean): RestartCause | undefined {
  if (session.project !== wanted.project) return 'otherProject';
  if (wanted.fresh) return 'fresh';
  if (session.stack !== wanted.stack) return 'otherStack';
  if (session.configuration !== wanted.configuration) return 'configuration';
  if (session.code === undefined || wanted.code === undefined) return 'untracked';
  if (session.code !== wanted.code) return 'code';
  return healthy ? undefined : 'unhealthy';
}

const FILE = 'environment.json';

/** Beside the registry of projects: a later run is a new process, and reads no variable an earlier one set. */
export function environmentSessionFile(machine: UserMachine): string {
  const paths = machine.platform === 'win32' ? path.win32 : path.posix;
  return paths.join(paths.dirname(registryFile(machine)), FILE);
}

export class EnvironmentSessionFile {
  constructor(readonly file: string) {}

  read(): EnvironmentSession | undefined {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8')) as EnvironmentSession;
    } catch {
      return undefined;
    }
  }

  write(session: EnvironmentSession): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, `${JSON.stringify(session, null, 2)}\n`, { mode: 0o600 });
    fs.chmodSync(this.file, 0o600);
  }

  clear(): void {
    fs.rmSync(this.file, { force: true });
  }
}
