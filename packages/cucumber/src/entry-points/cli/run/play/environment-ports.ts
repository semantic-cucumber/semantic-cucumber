import type { ExitCode } from '../../exit-code';
import { teardownOnStrayFailure, type StrayFailureWatch } from '../../environment/stray-failure';
import type { EnvironmentSessionFile } from '../../environment/environment-session';
import { environmentSessions, keepEnvironment, type StartedEnvironment } from '../../environment/kept-environment';
import {
  probeHealthAddress,
  runEnvCommand,
  startInBackground,
  teardownOnInterrupt,
  waitUntilHealthy,
  type BackgroundCommand,
  type HealthAddress,
} from '../../environment/run-environment';

export interface EnvironmentCommands {
  run(command: string, logFile: string): Promise<void>;
  startInBackground(command: string, logFile: string): BackgroundCommand;
  awaitHealth(url: string, seconds: number, background: BackgroundCommand | undefined): Promise<void>;
  probe(url: string): Promise<HealthAddress>;
}

/** What the environment's lifecycle reaches outside the run: the commands, the kept sessions, the signals. */
export interface EnvironmentPorts {
  readonly commands: EnvironmentCommands;
  readonly sessions: EnvironmentSessionFile;
  keep(sessions: EnvironmentSessionFile, started: StartedEnvironment): void;
  /** Interrupted, the process tears down, then exits with what `exitCode` answered when the interruption came. */
  armInterrupt(teardown: () => Promise<void>, exitCode: () => ExitCode): void;
  /** Until what it returns is called, a failure outside every step tears down too. */
  armStrayFailure(watch: Pick<StrayFailureWatch, 'teardown' | 'known' | 'say'>): () => void;
}

export function processEnvironmentPorts(): EnvironmentPorts {
  return {
    commands: {
      run: (command, logFile) => runEnvCommand(command, logFile),
      startInBackground: (command, logFile) => startInBackground(command, logFile),
      awaitHealth: (url, seconds, background) => waitUntilHealthy(url, seconds, background),
      probe: (url) => probeHealthAddress(url),
    },
    sessions: environmentSessions(),
    keep: keepEnvironment,
    armInterrupt: (teardown, exitCode) => {
      teardownOnInterrupt(teardown, (code) => process.exit(code), process, exitCode);
    },
    armStrayFailure: (watch) => teardownOnStrayFailure({ ...watch, exit: (code) => process.exit(code), host: process }),
  };
}
