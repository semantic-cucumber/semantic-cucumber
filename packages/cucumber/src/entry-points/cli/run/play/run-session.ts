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
    await this.environment.refuseAnAnswerAlreadyThere();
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

  reportFailure(error: unknown): void {
    const failure = runFailureOf(
      { ...this.stoppedAt(), reason: reasonOf(error) },
      failureSourcesOf(this.live.enabled ? 'server' : 'terminal'),
      this.context.translate,
    );
    for (const line of failureLines(failure, this.context.translate)) this.closing.err(line);
    this.live.send(runFailureEvent(failure));
  }

  private stoppedAt(): FailurePoint {
    const environmentStop = this.runTookOver ? undefined : this.environment.stoppedAt();
    return environmentStop ?? runItselfStopped(this.context.host.commandLine);
  }

  async close(stream: string): Promise<void> {
    fs.rmSync(stream, { force: true });
    for (const file of this.discarded) fs.rmSync(file, { recursive: true, force: true });
    // The served report reads a persisted trace: the app no longer needs to run. While it is served, a
    // signal must still end the process: Playwright's own SIGTERM handler closes browsers without exiting.
    this.phases.downBegins({ environmentKept: this.environment.isKept });
    await this.environment.tearDown();
    this.phases.downEnds();
    this.context.console.out('');
    this.closing.replayOn(this.context.console);
  }
}
