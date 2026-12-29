import { ENVIRONMENT_LOGS } from '../../../../configuration/project/reports-layout';
import { ServiceUnavailable } from '../../../../support/failures/service-unavailable';
import { EXIT_CODE, type ExitCode } from '../../exit-code';
import fs from 'node:fs';
import path from 'node:path';
import type { MessageKey, Translate } from '../../../../i18n';
import { clearRunStopped, markRunStopped } from '../../../../configuration/project/run-variables';
import { shownPath } from '../../../../configuration/project/shown-path';
import { shownNameOf } from '../../../../workspace/registry/identity/project-identity';
import { projectFolderOf, projectName } from '../../../../workspace/registry/project-name';
import type { Console } from '../../console';
import { environmentAnnouncement, environmentEvent, keptAnnouncement } from '../../environment/environment-announcement';
import { releaseAfterRun, type EnvironmentPlan } from '../../environment/environment-reuse';
import { IDLE_MINUTES } from '../../environment/kept-environment';
import { once, type BackgroundCommand, type HealthAddress } from '../../environment/run-environment';
import { logFileTail } from '../failure/log-tail';
import { environmentIdentityOf, environmentPlanOf, type EnvironmentFacts } from './environment-plan';
import { failurePointOf, healthSecondsOf, type EnvironmentLogs, type EnvironmentStep, type FailurePoint } from '../failure/failure-point';
import type { LiveEvents } from './live-events';
import type { RunContext } from './run-context';
import type { RunHost } from './run-host';
import { processEnvironmentPorts, type EnvironmentPorts } from './environment-ports';

export class EnvironmentLifecycle {
  private kept: boolean;
  private result: ExitCode | undefined;
  private tornDown = false;
  private answeredBeforeUp = false;
  private stopWatching: () => void = () => undefined;
  private background: BackgroundCommand | undefined;
  private step: EnvironmentStep | undefined;
  private readonly logs: EnvironmentLogs;
  private readonly console: Console;
  private readonly translate: Translate<MessageKey>;
  private readonly host: RunHost;
  readonly tearDown: () => Promise<void>;

  private constructor(
    private readonly facts: EnvironmentFacts,
    private readonly plan: EnvironmentPlan,
    private readonly ports: EnvironmentPorts,
    context: RunContext,
    private readonly live: LiveEvents,
  ) {
    this.logs = logsOf(facts.reports);
    this.console = context.console;
    this.translate = context.translate;
    this.host = context.host;
    this.kept = plan.kind === 'reuse';
    // Torn down whatever happens — success, failed run, failed start, or an interruption — unless kept for the next runs.
    this.tearDown = once(() => this.tearDownNow());
  }

  static async open(
    facts: EnvironmentFacts,
    context: RunContext,
    live: LiveEvents,
    ports: EnvironmentPorts = processEnvironmentPorts(),
  ): Promise<EnvironmentLifecycle> {
    const logs = logsOf(facts.reports);
    if (facts.env?.up !== undefined || facts.env?.down !== undefined) fs.writeFileSync(logs.environment, '');
    const plan = await environmentPlanOf(facts, ports.sessions, logs.environment, context);
    return EnvironmentLifecycle.planned(facts, plan, context, live, ports);
  }

  static planned(
    facts: EnvironmentFacts,
    plan: EnvironmentPlan,
    context: RunContext,
    live: LiveEvents,
    ports: EnvironmentPorts,
  ): EnvironmentLifecycle {
    const lifecycle = new EnvironmentLifecycle(facts, plan, ports, context, live);
    clearRunStopped(context.host.environment);
    ports.armInterrupt(lifecycle.tearDown, () => lifecycle.result ?? EXIT_CODE.interrupted);
    lifecycle.stopWatching = ports.armStrayFailure({ teardown: lifecycle.tearDown, known: () => lifecycle.result, say: (error) => lifecycle.sayStrayFailure(error) });
    return lifecycle;
  }

  /** The run has its result: an interruption of what is left, the teardown and the served report, no longer changes it. */
  runEnded(code: ExitCode): void {
    this.result = code;
  }

  /** The run is over: what its process still does is no longer the suite's. */
  release(): void {
    this.stopWatching();
  }

  get isKept(): boolean {
    return this.kept;
  }

  get raises(): boolean {
    return this.plan.kind === 'start';
  }

  announce(): void {
    const { env } = this.facts;
    if (env?.up !== undefined || env?.start !== undefined)
      this.live.send(environmentEvent(environmentAnnouncement(this.plan, this.translate, this.host.now())));
  }

  /**
   * An application left by an earlier run would pass for the one `start` starts, which dies on the taken port, or takes
   * another. With `up`, a service it raises may answer too: only an application there both before and after is refused.
   */
  async lookForAnEarlierApplication(): Promise<void> {
    this.answeredBeforeUp = (await this.healthAddressBeforeStart()) === 'answering';
    if (this.answeredBeforeUp && this.facts.env?.up === undefined) this.refuseTheEarlierApplication('run.healthTaken');
  }

  async raise(): Promise<void> {
    this.refuseOnceTornDown();
    this.deleteTraceOfAnEarlierService();
    await this.runUp();
    const stillThere = this.answeredBeforeUp && (await this.healthAddressBeforeStart()) !== 'free';
    this.refuseOnceTornDown();
    if (stillThere) this.refuseTheEarlierApplication('run.healthTakenBeforeUp');
    this.startBackground();
    await this.awaitHealth();
    this.refuseOnceTornDown();
    if (this.plan.kind === 'start' && this.plan.keep) this.keepForNextRuns();
  }

  private async healthAddressBeforeStart(): Promise<HealthAddress> {
    const { env } = this.facts;
    return env?.start === undefined || env.health === undefined ? 'free' : this.ports.commands.probe(env.health);
  }

  private refuseTheEarlierApplication(reason: 'run.healthTaken' | 'run.healthTakenBeforeUp'): never {
    this.step = 'start';
    // Nothing started: the failure must not show the log an earlier start left.
    fs.writeFileSync(this.logs.start, '');
    throw new ServiceUnavailable(this.translate(reason, { url: this.facts.env?.health ?? '' }));
  }

  // Interrupted meanwhile, the environment is coming down: what would start now, nothing would stop.
  private refuseOnceTornDown(): void {
    if (this.tornDown) throw new ServiceUnavailable(this.translate('run.environmentStopped'));
  }

  // A service the run starts writes its own start, and one left by an earlier service would speak for it. A service
  // the project started itself has already written its start: its trace is emptied by the formatter, which keeps it.
  private deleteTraceOfAnEarlierService(): void {
    const { env, sequenceTrace } = this.facts;
    if (sequenceTrace === undefined || (env?.up === undefined && env?.start === undefined)) return;
    fs.rmSync(path.resolve(this.host.cwd, sequenceTrace), { force: true });
  }

  stoppedAt(): FailurePoint | undefined {
    if (this.step === undefined) return undefined;
    return failurePointOf({
      step: this.step,
      env: this.facts.env,
      logs: this.logs,
      startDied: this.background !== undefined && !this.background.running(),
      commandLine: this.host.commandLine,
    });
  }

  private async runUp(): Promise<void> {
    const up = this.facts.env?.up;
    if (up === undefined) return;
    this.step = 'up';
    this.console.out(this.translate('run.startup', { log: shownPath(this.logs.environment) }));
    await this.ports.commands.run(up, this.logs.environment);
  }

  private startBackground(): void {
    const start = this.facts.env?.start;
    if (start === undefined) return;
    this.step = 'start';
    this.console.out(this.translate('run.background', { command: start }));
    this.background = this.ports.commands.startInBackground(start, this.logs.start);
  }

  private async awaitHealth(): Promise<void> {
    const { env } = this.facts;
    if (env?.health === undefined) return;
    this.step = 'health';
    this.console.out(this.translate('run.waitingHealth', { url: env.health }));
    await this.ports.commands.awaitHealth(env.health, healthSecondsOf(env), this.background);
  }

  private keepForNextRuns(): void {
    this.ports.keep(this.ports.sessions, {
      ...environmentIdentityOf(this.facts, this.host.cwd),
      env: this.facts.env ?? {},
      variables: this.facts.runVariables,
      ...(this.background?.pid === undefined ? {} : { backgroundPid: this.background.pid }),
    });
    this.kept = true;
    this.console.out(this.translate('run.envKept', { minutes: IDLE_MINUTES }));
  }

  private async tearDownNow(): Promise<void> {
    this.tornDown = true;
    markRunStopped(this.host.environment);
    if (this.kept) {
      releaseAfterRun(this.ports.sessions, this.host.pid, this.host.now());
      this.live.send(
        environmentEvent(keptAnnouncement({ name: shownNameOf({ path: projectFolderOf(this.facts.base, this.host.cwd), name: projectName(this.facts.base) }), sessionFile: this.ports.sessions.file }, this.translate)),
      );
      this.console.out(this.translate('run.envKeptAfterRun', { minutes: IDLE_MINUTES }));
      return;
    }
    await this.background?.stop();
    const down = this.facts.env?.down;
    if (down === undefined) return;
    await this.ports.commands.run(down, this.logs.environment).then(
      () => this.console.out(this.translate('run.teardown')),
      (error) => this.sayIncompleteTeardown(error),
    );
  }

  private sayStrayFailure(error: unknown): void {
    this.console.err(this.translate('run.strayFailure'));
    this.console.err(error instanceof Error ? (error.stack ?? error.message) : String(error));
  }

  private sayIncompleteTeardown(error: unknown): void {
    this.console.err(this.translate('run.teardownIncomplete', { reason: error instanceof Error ? error.message : String(error) }));
    for (const line of logFileTail(this.logs.environment)) this.console.err(`  │ ${line}`);
    this.console.err(this.translate('run.failure.log', { log: shownPath(this.logs.environment) }));
  }
}

// Docker and its kin print hundreds of lines: kept in a log, shown when they fail.
function logsOf(reports: string): EnvironmentLogs {
  return { environment: path.resolve(reports, ENVIRONMENT_LOGS.up), start: path.resolve(reports, ENVIRONMENT_LOGS.start) };
}
