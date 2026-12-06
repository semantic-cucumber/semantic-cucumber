import type { RunEnv } from '../../../../configuration/project/run-config';
import type { RunStep } from './run-failure';

const DEFAULT_HEALTH_SECONDS = 180;

export type EnvironmentStep = Exclude<RunStep, 'cucumber'>;

export interface EnvironmentLogs {
  readonly environment: string;
  readonly start: string;
}

export interface FailurePoint {
  readonly step: RunStep;
  readonly command: string;
  readonly logFile?: string;
  readonly health?: { readonly url: string; readonly seconds: number };
}

export interface RunStop {
  readonly step: EnvironmentStep;
  readonly env: RunEnv | undefined;
  readonly logs: EnvironmentLogs;
  readonly startDied: boolean;
  readonly commandLine: readonly string[];
}

export function healthSecondsOf(env: RunEnv | undefined): number {
  return env?.healthTimeoutSeconds ?? DEFAULT_HEALTH_SECONDS;
}

export function runItselfStopped(commandLine: readonly string[]): FailurePoint {
  return { step: 'cucumber', command: ['semantic-cucumber', ...commandLine].join(' ') };
}

export function failurePointOf(stop: RunStop): FailurePoint {
  const { env } = stop;
  // A start command that died while the health was awaited failed at its start, not at the health.
  const step: EnvironmentStep = stop.step === 'health' && stop.startDied ? 'start' : stop.step;
  const logFile = logOf(step, env, stop.logs);
  return {
    step,
    command: stepCommand(step, env, stop.commandLine),
    ...(logFile !== undefined ? { logFile } : {}),
    ...(step === 'health' && env?.health !== undefined ? { health: { url: env.health, seconds: healthSecondsOf(env) } } : {}),
  };
}

/** The command of the step a run stopped at, as the project declared it. */
function stepCommand(step: EnvironmentStep, env: RunEnv | undefined, commandLine: readonly string[]): string {
  if (step === 'up' && env?.up !== undefined) return env.up;
  if ((step === 'start' || step === 'health') && env?.start !== undefined) return env.start;
  if (step === 'health' && env?.up !== undefined) return env.up;
  return runItselfStopped(commandLine).command;
}

/** The log of the step a run stopped at: the background command's own, else the one of `up`. */
function logOf(step: EnvironmentStep, env: RunEnv | undefined, logs: EnvironmentLogs): string | undefined {
  if ((step === 'start' || step === 'health') && env?.start !== undefined) return logs.start;
  if ((step === 'up' || step === 'health') && env?.up !== undefined) return logs.environment;
  return undefined;
}
