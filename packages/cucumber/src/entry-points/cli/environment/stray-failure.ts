import { EXIT_CODE, type ExitCode } from '../exit-code';

export interface WatchedProcess {
  on(event: 'uncaughtException', listener: (error: unknown) => void): unknown;
  off(event: 'uncaughtException', listener: (error: unknown) => void): unknown;
  listenerCount(event: 'uncaughtException'): number;
}

export interface StrayFailureWatch {
  teardown(): Promise<void>;
  /** The code of a run that has its result; none before. */
  known(): ExitCode | undefined;
  say(error: unknown): void;
  exit(code: ExitCode): void;
  readonly host: WatchedProcess;
}

/**
 * What the suite's code throws outside every step, such as a connection of its own that `env.down` closes, would end
 * the process on the spot: nothing torn down, and a run already green ended in failure.
 */
export function teardownOnStrayFailure({ teardown, known, say, exit, host }: StrayFailureWatch): () => void {
  let ending = false;
  let said = false;
  const failed = (error: unknown): void => {
    // Cucumber listens while a step plays, and gives the failure to that step.
    if (ending || host.listenerCount('uncaughtException') > 1) return;
    ending = known() === undefined;
    // Said once: a console that can no longer be written fails here too, and would say its own failure without end.
    if (!said) {
      said = true;
      say(error);
    }
    if (ending) void teardown().finally(() => exit(EXIT_CODE.projectAtFault));
  };
  host.on('uncaughtException', failed);
  return () => void host.off('uncaughtException', failed);
}
