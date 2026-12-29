import { internalErrorMessage } from '../../command-outcome';
import { describedFailure } from '../../described-failure';
import { EXIT_CODE, exitCodeOf, type ExitCode } from '../../exit-code';
import fs from 'node:fs';
import { NO_STACK } from '../../../../configuration/project/run-timings';
import type { ScenarioRun } from '../../../../model/facts/run/execution';
import type { Console } from '../../console';
import { DeferredConsole } from '../../deferred-console';
import { runFailureOf } from '../failure/failed-step';
import { failureLines, reasonOf, runFailureEvent } from '../failure/run-failure';
import { EnvironmentLifecycle } from './environment-lifecycle';
import { failureSourcesOf } from '../failure/failure-sources';
import { runItselfStopped, type FailurePoint } from '../failure/failure-point';
import type { EnvironmentFacts } from './environment-plan';
import { LiveEvents } from './live-events';
import type { RunContext } from './run-context';
import { RunPhases } from './run-phases';

export interface RunSessionFacts extends EnvironmentFacts {
  readonly partial: boolean;
}

/** What the run concludes is known before the teardown, but said after it: the last lines are the verdict. */
export class RunSession {
  private readonly closing = new DeferredConsole();
  private readonly discarded: string[] = [];
  private runTookOver = false;

  private constructor(
    private readonly environment: EnvironmentLifecycle,
    private readonly phases: RunPhases,
    private readonly live: LiveEvents,
    private readonly context: RunContext,
  ) {}

  static async open(facts: RunSessionFacts, context: RunContext): Promise<RunSession> {
    const live = LiveEvents.of(context.host);
    const environment = await EnvironmentLifecycle.open(facts, context, live);
    const phases = new RunPhases(
      { env: facts.env, reports: facts.reports, stackName: facts.stack?.label ?? NO_STACK, partial: facts.partial },
      (line) => live.send(line),
    );
    environment.announce();
    return new RunSession(environment, phases, live, context);
  }

  /** The console whose lines are said after the teardown: the reason the run stopped must not scroll away under it. */
  get closingConsole(): Console {
    return this.closing;
  }

  async raiseEnvironment(): Promise<void> {
    if (!this.environment.raises) return;
    await this.environment.lookForAnEarlierApplication();
    this.phases.upBegins();
    await this.environment.raise();
  }

  /** From here on, what stops the run is the run's own doing, no longer the environment's. */
  async takeOver<Outcome>(play: () => Promise<Outcome>): Promise<Outcome> {
    this.runTookOver = true;
    return play();
  }

  async playScenarios(planned: readonly string[], previousRuns: readonly ScenarioRun[], play: () => Promise<boolean>): Promise<boolean> {
    this.phases.scenariosBegin(planned, previousRuns);
    const success = await play();
    this.phases.scenariosEnd();
    return success;
  }

  discardAfterRun(file: string | undefined): void {
    if (file !== undefined) this.discarded.push(file);
  }

  /** Says why the run stopped, and answers the code it ends with. */
  reportFailure(error: unknown): ExitCode {
    const failure = runFailureOf(
      { ...this.stoppedAt(), reason: describedFailure(error, this.context.translate) ?? reasonOf(error) },
      failureSourcesOf(this.live.enabled ? 'server' : 'terminal'),
      this.context.translate,
    );
    for (const line of failureLines(failure, this.context.translate)) this.closing.err(line);
    this.live.send(runFailureEvent(failure));
    const code = exitCodeOf(error);
    if (code === EXIT_CODE.internalError) this.closing.err(internalErrorMessage(error, this.context.translate));
    return code;
  }

  /** From here on, an interruption no longer changes how the run ended. */
  ended(code: ExitCode): void {
    this.environment.runEnded(code);
  }

  /** Once the run has said its last word. */
  release(): void {
    this.environment.release();
  }

  private stoppedAt(): FailurePoint {
    const environmentStop = this.runTookOver ? undefined : this.environment.stoppedAt();
    return environmentStop ?? runItselfStopped(this.context.host.commandLine);
  }

  async close(stream: string): Promise<void> {
    // The served report reads a persisted trace: the app no longer needs to run. While it is served, a
    // signal must still end the process: Playwright's own SIGTERM handler closes browsers without exiting.
    this.phases.downBegins({ environmentKept: this.environment.isKept });
    await this.environment.tearDown();
    this.phases.downEnds();
    // After the teardown: a file that cannot be removed must not leave the environment up.
    removeWhatCanBe(() => fs.rmSync(stream, { force: true }));
    for (const folder of this.discarded) removeWhatCanBe(() => fs.rmSync(folder, { recursive: true, force: true }));
    this.context.console.out('');
    this.closing.replayOn(this.context.console);
  }
}

function removeWhatCanBe(remove: () => void): void {
  try {
    remove();
  } catch {
    // Left behind, it changes nothing of the run.
  }
}
