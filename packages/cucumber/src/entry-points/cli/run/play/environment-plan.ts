import path from 'node:path';
import type { RunEnv } from '../../../../configuration/project/run-config';
import type { ResolvedStack } from '../../../../configuration/project/run-stacks';
import { NO_STACK } from '../../../../configuration/project/run-timings';
import { configurationFingerprint } from '../../environment/environment-identity';
import { stopKeptEnvironment } from '../../environment/environment-keeper';
import { planEnvironment, type EnvironmentPlan } from '../../environment/environment-reuse';
import type { MessageKey, Translate } from '../../../../i18n';
import { shownPath } from '../../../../configuration/project/shown-path';
import { ServiceUnavailable } from '../../../../support/failures/service-unavailable';
import type { Console } from '../../console';
import type { EnvironmentSession, EnvironmentSessionFile } from '../../environment/environment-session';
import { answersHealth, codeStateOf, planLines } from '../../environment/kept-environment';
import type { MountVariables } from '../mount-variables';
import { isContinuousIntegration } from '../run-serving';
import type { RunContext } from './run-context';

export interface EnvironmentFacts {
  readonly env: RunEnv | undefined;
  readonly base: string;
  readonly reports: string;
  readonly stack: ResolvedStack | undefined;
  readonly mounts: MountVariables;
  /** The variables the environment commands receive, which a kept environment records. */
  readonly runVariables: Readonly<Record<string, string>>;
  readonly fresh: boolean;
  readonly reuse: boolean;
  readonly sequenceTrace: string | undefined;
}

export async function environmentPlanOf(
  facts: EnvironmentFacts,
  sessions: EnvironmentSessionFile,
  environmentLog: string,
  { console, translate, host }: RunContext,
): Promise<EnvironmentPlan> {
  if (facts.env?.up === undefined && facts.env?.start === undefined) return { kind: 'start', keep: false };
  const plan = await planEnvironment({
    sessions,
    wanted: { ...environmentIdentityOf(facts, host.cwd), fresh: facts.fresh },
    reuse: facts.reuse,
    ci: isContinuousIntegration(host.environment),
    pid: host.pid,
    now: host.now,
    healthy: answersHealth,
    stop: (session) => stopForThisRun(session, environmentLog, console, translate),
  });
  for (const line of planLines(plan, translate)) console.out(line);
  return plan;
}

async function stopForThisRun(session: EnvironmentSession, log: string, console: Console, translate: Translate<MessageKey>): Promise<void> {
  try {
    if ((await stopKeptEnvironment(session, log)) === 'folderGone') console.err(translate('run.keptFolderGone', { project: session.project }));
  } catch (error) {
    throw new ServiceUnavailable(translate('run.keptEnvironmentStays', { project: session.project, reason: error instanceof Error ? error.message : String(error), log: shownPath(log) }));
  }
}

export function environmentIdentityOf(
  facts: EnvironmentFacts,
  project: string,
): {
  readonly project: string;
  readonly stack: string;
  readonly configuration: string;
  readonly code?: string;
} {
  return {
    project,
    stack: facts.stack?.label ?? NO_STACK,
    configuration: configurationFingerprint(project, facts.env, { ...(facts.stack?.vars ?? {}), ...facts.mounts.values }),
    ...codeStateOf(project, [path.resolve(facts.base), path.resolve(facts.reports)]),
  };
}
