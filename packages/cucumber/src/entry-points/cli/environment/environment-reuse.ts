import type { EnvironmentSession, EnvironmentSessionFile, RestartCause, WantedEnvironment } from './environment-session';
import { reuseVerdict } from './environment-session';

/** What a run does with the environment, decided before anything is raised. */
export type EnvironmentPlan =
  | { readonly kind: 'reuse'; readonly session: EnvironmentSession }
  | { readonly kind: 'start'; readonly keep: boolean; readonly stopped?: StoppedSession; readonly ignoredInCi?: true };

/** A session stopped before this run starts its own, and why. */
export interface StoppedSession {
  readonly project: string;
  readonly cause: RestartCause | 'oneAtATime';
}

export interface EnvironmentChoice {
  readonly sessions: EnvironmentSessionFile;
  readonly wanted: WantedEnvironment;
  /** `--reuse-env` given. */
  readonly reuse: boolean;
  readonly ci: boolean;
  readonly pid: number;
  now(): number;
  healthy(session: EnvironmentSession): Promise<boolean>;
  stop(session: EnvironmentSession): Promise<void>;
}

/**
 * Reuses the kept environment when it is the right one, and claims it for this run; otherwise stops it, since one
 * environment at a time holds the ports, and says the run starts its own — kept for the next runs with `--reuse-env`.
 */
export async function planEnvironment(choice: EnvironmentChoice): Promise<EnvironmentPlan> {
  const session = choice.sessions.read();
  const keep = choice.reuse && !choice.ci;
  const ignoredInCi = choice.reuse && choice.ci ? ({ ignoredInCi: true } as const) : {};
  if (session === undefined) return { kind: 'start', keep, ...ignoredInCi };

  if (keep) {
    const identified = reuseVerdict(session, choice.wanted, true);
    const verdict = identified.kind === 'reuse' ? reuseVerdict(session, choice.wanted, await choice.healthy(session)) : identified;
    if (verdict.kind === 'reuse') {
      const claimed = { ...session, lastRunAt: choice.now(), runningPid: choice.pid };
      choice.sessions.write(claimed);
      return { kind: 'reuse', session: claimed };
    }
    await release(choice, session);
    return { kind: 'start', keep, stopped: { project: session.project, cause: verdict.cause } };
  }

  await release(choice, session);
  return { kind: 'start', keep, stopped: { project: session.project, cause: 'oneAtATime' }, ...ignoredInCi };
}

async function release(choice: EnvironmentChoice, session: EnvironmentSession): Promise<void> {
  await choice.stop(session);
  choice.sessions.clear();
}

/** Once the run is over, the environment stays for the next one: the idle delay starts again from now. */
export function releaseAfterRun(sessions: EnvironmentSessionFile, pid: number, now: number): void {
  const session = sessions.read();
  if (session === undefined || session.runningPid !== pid) return;
  const { runningPid: _released, ...rest } = session;
  sessions.write({ ...rest, lastRunAt: now });
}
