import type { EnvironmentSessionFile } from '../../environment/environment-session';
import { environmentSessions, keepEnvironment, type StartedEnvironment } from '../../environment/kept-environment';
import {
  runEnvCommand,
  somethingAnswers,
  startInBackground,
  teardownOnInterrupt,
  waitUntilHealthy,
  type BackgroundCommand,
} from '../../environment/run-environment';

export interface EnvironmentCommands {
  run(command: string, logFile: string): Promise<void>;
  startInBackground(command: string, logFile: string): BackgroundCommand;
  awaitHealth(url: string, seconds: number, background: BackgroundCommand | undefined): Promise<void>;
  answers(url: string): Promise<boolean>;
}

/** What the environment's lifecycle reaches outside the run: the commands, the kept sessions, the signals. */
export interface EnvironmentPorts {
  readonly commands: EnvironmentCommands;
  readonly sessions: EnvironmentSessionFile;
  keep(sessions: EnvironmentSessionFile, started: StartedEnvironment): void;
  armInterrupt(teardown: () => Promise<void>): void;
}

export function processEnvironmentPorts(): EnvironmentPorts {
  return {
    commands: {
      run: (command, logFile) => runEnvCommand(command, logFile),
      startInBackground: (command, logFile) => startInBackground(command, logFile),
      awaitHealth: (url, seconds, background) => waitUntilHealthy(url, seconds, background),
      answers: (url) => somethingAnswers(url),
    },
    sessions: environmentSessions(),
    keep: keepEnvironment,
    armInterrupt: (teardown) => {
      teardownOnInterrupt(teardown);
    },
  };
}
