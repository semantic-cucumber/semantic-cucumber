import { MistypedConfiguration, describeUnknownKeys } from '../../configuration/project/schema/configuration-problems';
import { misspeltReportOptions, mistypedReportOptions, type ReportOptions } from '../../configuration/project/schema/report-options';
import { LIVE_SCENARIOS_VARIABLE, isRunStopped, takeReportFacts, type RunReportFacts } from '../../configuration/project/run-variables';
import { sayUnknownConfigurationKeysOnce } from '../../configuration/project/schema/configuration-notice';
import { ReportFailed, asReportWork } from '../../support/failures/report-failed';
import { markedLine } from '../../support/run-stream';
import type { MessageKey, Translate } from '../../i18n';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { publishedAssets } from './published-assets';
import { publishedRun } from './published-run';
import { withoutTheFoldersOfThisMachine } from './folders-of-this-machine';
import { loadRunConfig, projectLocale, projectTranslator } from '../../configuration/project/run-config';
import { checkPointerOf, type CheckPointer } from '../../report/generation/check-pointer';
import { httpRoutesInput } from '../cli/options';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Formatter, type IFormatterOptions } from '@cucumber/cucumber';
import type * as messages from '@cucumber/messages';
import { check, type CheckResult } from '../../model/check';
import { traceToJoin } from '../../model/sequence/sequence-diagnosis-reader';
import { withReferenceFeatures, type ScenarioRun } from '../../model/facts/run/execution';
import { executionLog } from '../../runtime/observation/execution-log';
import { offeredHeldSystems } from '../../runtime/systems/held-readers';
import { buildSequenceDiagrams, readTrace } from '../../model/sequence';
import { emptyTraceBeforeRun, maskTraceInPlace } from '../../model/sequence/trace-file';
import { linesOfFile } from '../../model/sequence/file-lines';
import { writeRunFile } from '../../model/facts/run/run-file';
import { openingAddress } from '../server/access/access-routes';
import { openThrough } from '../server/access/opening-file';
import { ServerAccess } from '../server/access/server-access';
import { openingFile } from '../../configuration/user/registry-location';
import { serveReport, openInBrowser } from '../server/serve';
import { recordWrittenRun } from '../../workspace/registry/written-run';
import type { ProjectChoice } from '../../workspace/registry/applications/project-choices';
import { projectApplication } from '../../workspace/registry/applications/project-application';
import { withProjectRoutes } from '../../workspace/registry/project-routes';
import { machineReportsOf } from '../../report/pages/run-report/document/reference-report';
import { DEFAULT_PORT } from '../../configuration/user/user-settings';
import { userSettings, userSettingsFile } from '../../configuration/user/user-settings-access';
import { describeProblem } from '../../configuration/user/settings-problems';
import { migrationMarker } from '../../model/facts/project/migration-marker';
import { readRunVariables } from '../../configuration/project/run-variables';
import type { SuitePlayed } from '../../configuration/project/run-filter';
import { identityOf } from '../../vocabulary/scenario-identity';
import { suitePlayedUnderTheProjectCommand } from './default-plan';
import { endRun, type EndedRun } from '../../report/generation/run-end';
import type { RouteReading } from '../../model/judgements/project/route-reading';
import { fetchServedRoutes, routeSourceNotice, servedRoutesNotice } from '../../model/facts/project/route-inventory';
import { attachExecutionReport, takeOverEndOfRunNotices } from '../../report/generation/end-of-run-notices';
import { formatRunSummary, summarizeRun } from '../../report/generation/run-summary';
import { projectName } from '../../workspace/registry/project-name';
import { liveStepLine } from '../../report/generation/live-step';
import { stepOutcomes } from '../../model/facts/run/step-outcomes';
import { startedInWorker } from '../../report/generation/parallel-workers';
import { renderRunPage, runPageProjects } from './run-page';
import { indexedRecordsOf, scenarioRunOf, statusOf, type RunContext } from './collected-runs';
import { ExecutedSteps } from './executed-steps';
import { RunCircumstances } from './run-circumstances';
import { TestRunHooks } from './test-run-hooks';
import { useDeclaredSecretNames } from '../../configuration/project/secret-names';
import { ReportsLayout } from '../../configuration/project/reports-layout';
import { RUN_REMARK_KEYS } from './run-remark';
import { analysedOnce, finalAttempts, persistsTraceOnly, reportDelivery } from './execution-report-rules';

function reportOptionsIn(options: unknown, translate: Translate<MessageKey>): ReportOptions {
  const mistyped = mistypedReportOptions(options);
  if (mistyped.length > 0) throw new MistypedConfiguration(mistyped, '--format-options');
  const misspelt = misspeltReportOptions(options);
  if (misspelt.length > 0) process.stderr.write(`${describeUnknownKeys(misspelt, translate, '--format-options')}\n`);
  return options as ReportOptions;
}

interface OpenedReport {
  readonly translate: Translate<MessageKey>;
  readonly settings: ReportOptions;
  readonly run: RunReportFacts | undefined;
}

function openedReport({ cwd, parsedArgvOptions }: IFormatterOptions): OpenedReport {
  const translate = projectTranslator(cwd, process.env);
  sayUnknownConfigurationKeysOnce(cwd, () => translate, (text) => process.stderr.write(`${text}\n`));
  useDeclaredSecretNames(cwd);
  const settings = reportOptionsIn(parsedArgvOptions ?? {}, translate);
  emptyTraceBeforeRun(settings.trace, cwd, process.argv);
  return { translate, settings, run: takeReportFacts(process.env) };
}

/**
 * A Cucumber formatter that, once the run is over, generates the semantic report
 * enriched with what actually happened, and hands back a link.
 *
 * In-process by design: it reads the run's outcomes here, and later (payloads,
 * silent effects) it will read the library's live observations — impossible from
 * a separate pass over a JSON dump.
 *
 * Output is driven by --format-options (not the format target, whose stream path
 * is not reliably known): `{"out":"file.html"}` writes there, `{"serve":true}` with it
 * also serves; without `out` the page is served and the URL printed (the server holds the process open, so run
 * without `--exit`). `{"run":"runs.json"}` persists the raw outcomes so the report
 * can be re-rendered later without re-running (`report --from-run`). `{"root":"…"}`
 * points the analysis, `{"open":true}` opens it.
 */
export default class ExecutionReportFormatter extends Formatter {
  private readonly settings: ReportOptions;
  /** None under the project's own command, which says itself where the report is. */
  private readonly run: RunReportFacts | undefined;
  private readonly translate: Translate<MessageKey>;
  private playedInWorkers = false;
  private readonly testRunHooks = new TestRunHooks();
  private readonly circumstances = new RunCircumstances();
  private readonly withoutFolders = withoutTheFoldersOfThisMachine(process.cwd());
  private readonly executedSteps = new ExecutedSteps();

  constructor(options: IFormatterOptions) {
    super(options);
    const { translate, settings, run } = asReportWork(() => openedReport(options));
    this.translate = translate;
    this.settings = settings;
    this.run = run;

    attachExecutionReport();
    // A run file is what the summary is read from, under `run` as under the project's own command.
    if (this.settings.run !== undefined) takeOverEndOfRunNotices();
    options.eventBroadcaster.on('envelope', (envelope: messages.Envelope) => {
      if (envelope.testCaseStarted !== undefined && startedInWorker(envelope.testCaseStarted)) this.playedInWorkers = true;
    });
    options.eventBroadcaster.on('envelope', this.testRunHooks.listen);
    options.eventBroadcaster.on('envelope', this.circumstances.listen);
    options.eventBroadcaster.on('envelope', this.executedSteps.listen);

    // One `@@SCN@@`-prefixed line on stderr per finished scenario, which the page's console renders as a foldable row.
    // Only when the report's run button drives the run: in a terminal these lines are noise.
    if (this.run === undefined || process.env[LIVE_SCENARIOS_VARIABLE] !== '1') return;
    // And one `@@STEP@@` line as each step begins and ends, which the composer follows while it observes a scenario.
    options.eventBroadcaster.on('envelope', (envelope: messages.Envelope) => {
      const step = envelope.testStepStarted ?? envelope.testStepFinished;
      if (step === undefined) return;
      try {
        const attempt = this.eventDataCollector.getTestCaseAttempt(step.testCaseStartedId);
        const written = liveStepLine(attempt, step.testStepId, envelope.testStepFinished?.testStepResult, statusOf);
        if (written !== undefined) process.stderr.write(`${written}\n`);
      } catch {
        /* no attempt available: emit nothing rather than throw */
      }
    });
    options.eventBroadcaster.on('envelope', (envelope: messages.Envelope) => {
      const done = envelope.testCaseFinished;
      if (done === undefined || done.willBeRetried) return;
      try {
        const attempt = this.eventDataCollector.getTestCaseAttempt(done.testCaseStartedId);
        const event = {
          name: attempt.pickle.name,
          status: statusOf(attempt.worstTestStepResult.status),
          steps: stepOutcomes(attempt, statusOf).map(({ text, status }) => ({ text, status })),
        };
        process.stderr.write(`${markedLine('scenario', event)}\n`);
      } catch {
        /* no attempt available: emit nothing rather than throw */
      }
    });
  }


  private checkPointerOf(runFile: string): CheckPointer {
    return checkPointerOf(runFile, ReportsLayout.ofSuite(this.cwd, loadRunConfig(this.cwd).reports).runFile, this.cwd);
  }

  /** One reading for the model and the page: read twice, the page once showed none where the model counted them. */
  private routesOf(root: string, analysis: CheckResult, notice: (source: string) => void = () => undefined): RouteReading | undefined {
    return httpRoutesInput({ root }, { httpRoutes: this.run?.routes, httpExclude: this.run?.routesExclude }, notice, analysis, this.cwd);
  }

  /** The run's end, the same whether `run` or the project's own command played it: its model, then its history point. */
  private endTheRun(root: string, analysis: CheckResult, runFile: string, runs: readonly ScenarioRun[], replayAssets: Adapters.ReplayAssets | undefined, modelFolder?: string): EndedRun | undefined {
    if (analysis.featureFiles === 0) {
      // `run` says it once more where it keeps the suite's model.
      if (modelFolder === undefined) process.stderr.write(`\n${this.translate('run.analysisSawNoFeature', { root })}\n`);
      return undefined;
    }
    const announced = this.run === undefined && modelFolder === undefined;
    const notice = (source: string): void => void (announced && process.stderr.write(`\n${routeSourceNotice(source, path.relative(this.cwd, source), this.translate)}\n`));
    const routes = this.routesOf(root, analysis, notice);
    const ended = endRun({
      cwd: this.cwd,
      root,
      project: projectName(root, this.cwd),
      runFile,
      analysis,
      runs,
      provenance: this.circumstances.provenance,
      routes,
      ...(replayAssets !== undefined ? { replayAssets } : {}),
      ...(modelFolder !== undefined ? { modelFolder } : {}),
      ...(this.run?.suiteModelHere === true ? { keepsTheSuiteModelIfInterrupted: true } : {}),
      history: this.run === undefined ? { kind: 'fromPlayed' } : { kind: 'decided', stack: this.run.history },
    });
    // Under `run`, its end says it, with what became of the model.
    if (ended.interrupted !== undefined && this.run === undefined) process.stderr.write(`\n${this.translate('run.interruptedLeftOutOfHistory', { count: ended.interrupted.started, started: ended.interrupted.started, total: ended.interrupted.total })}\n`);
    if (ended.leftOutOfHistory !== undefined) process.stderr.write(`\n${this.translate('run.partialLeftOutOfHistory', { count: ended.leftOutOfHistory.played, played: ended.leftOutOfHistory.played, total: ended.leftOutOfHistory.total })}\n`);
    if (ended.remark !== undefined) process.stderr.write(`\n${this.translate(RUN_REMARK_KEYS[ended.remark])}\n`);
    if (announced) {
      if (ended.modelFile !== undefined) process.stderr.write(`\n${this.translate('run.modelWritten', { path: ended.modelFile })}\n`);
      process.stderr.write(`\n${formatRunSummary(summarizeRun(ended.model, runs, analysis.parameterTypeCoincidences, analysis.unreadValues, projectApplication(this.cwd)), this.translate, this.checkPointerOf(runFile))}\n`);
    }
    return ended;
  }

  /**
   * A stack narrower than the default one keeps the suite's model where it lies, yet its point joins its own curve:
   * its model is frozen aside for the store to keep, then dropped.
   */
  private joinTheStackCurve(root: string, analysis: CheckResult, runFile: string, runs: readonly ScenarioRun[], replayAssets: Adapters.ReplayAssets | undefined): void {
    const aside = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-stack-'));
    try {
      this.endTheRun(root, analysis, runFile, runs, replayAssets, aside);
    } finally {
      fs.rmSync(aside, { recursive: true, force: true });
    }
  }

  /**
   * Why this run writes nothing, when it does not. Played in workers, its measures stayed in their processes. Having
   * executed nothing, or stopped by a BeforeAll, it proved nothing: written, it would replace the last run by one of
   * no proven case.
   */
  private whyUnreported(): 'run.stoppedNoReport' | 'run.parallelNoReport' | 'run.stoppedBeforeScenarios' | 'run.nothingExecuted' | undefined {
    if (this.run !== undefined && isRunStopped(process.env)) return 'run.stoppedNoReport';
    if (this.playedInWorkers) return 'run.parallelNoReport';
    if (this.testRunHooks.stoppedTheRun) return 'run.stoppedBeforeScenarios';
    return this.executedSteps.none ? 'run.nothingExecuted' : undefined;
  }

  // Under `run`, its end reads the model back: an option of the project's own would leave it the former run's.
  private get writesModel(): boolean {
    return this.run === undefined ? this.settings.model !== false : !this.run.keepsSuiteModel;
  }

  /** Ends a run that writes nothing, saying why; false for a run to report. */
  private async endedUnreported(): Promise<boolean> {
    const why = this.whyUnreported();
    if (why === undefined) return false;
    process.stderr.write(`\n${this.translate(why)}\n`);
    await super.finished();
    return true;
  }

  async finished(): Promise<void> {
    try {
      await this.report();
    } catch (error) {
      throw new ReportFailed(error);
    }
  }

  private async report(): Promise<void> {
    if (await this.endedUnreported()) return;
    const runs = this.withSequences(withReferenceFeatures(this.collectRuns(await this.suitePlayed()))).map((run) => publishedRun(run, this.withoutFolders));
    const root = path.resolve(this.cwd, this.settings.root ?? '.');
    const captured = executionLog.snapshotReplayAssets();
    const replayAssets = captured === undefined ? undefined : publishedAssets(captured, this.withoutFolders);
    // Rendered from the runs as the run file restores them, so that a live report and one read back
    // agree on every node id — element shots included.
    const choices = (): ProjectChoice[] => runPageProjects(this.cwd, root);
    const analyseProject = (): CheckResult =>
      check({ root, ...(this.run?.features !== undefined ? { features: this.run.features } : {}), ...(this.run?.steps !== undefined ? { steps: this.run.steps } : {}), heldSystems: offeredHeldSystems() });
    // The model and the written page read the same sources: one analysis. A served page analyses again at each request, within the same scope.
    const analysis = analysedOnce(analyseProject);
    const render = (analysed: CheckResult, servedAmong: readonly ProjectChoice[] = []): string =>
      renderRunPage({
        cwd: this.cwd,
        root,
        analysis: analysed,
        routes: this.routesOf(root, analysed),
        runs,
        replayAssets,
        runFile: this.settings.run === undefined ? ReportsLayout.ofSuite(this.cwd, undefined).runFile : path.resolve(this.cwd, this.settings.run),
        settingsFile: userSettingsFile().file,
        port: this.settings.port ?? userSettings().port ?? DEFAULT_PORT,
      }, servedAmong);

    // The run is the expensive, unrepeatable part: persist its outcomes first,
    // before any rendering that could throw and lose them.
    let model: string | undefined;
    // A run the project's own command narrowed says so by what it played: the registry keeps the last complete one's date.
    let playedPartOfTheSuite = this.run?.partial === true;
    if (this.settings.run !== undefined) {
      const runFile = path.resolve(this.cwd, this.settings.run);
      fs.mkdirSync(path.dirname(runFile), { recursive: true });
      writeRunFile(runFile, runs, { assets: replayAssets, testRunHookFailed: this.testRunHooks.failed, provenance: this.circumstances.provenance, heldSystems: offeredHeldSystems() });
      if (this.writesModel) {
        // The project's own command runs against a live application too: its served routes are read before it stops.
        // `run` read them itself, before its scenarios, and says where its inventory is.
        if (this.run?.routes === undefined) {
          const servedRoutes = servedRoutesNotice(await fetchServedRoutes(this.cwd), this.translate);
          if (servedRoutes !== undefined) process.stderr.write(`\n${servedRoutes}\n`);
        }
        const ended = this.endTheRun(root, analysis(), runFile, runs, replayAssets);
        model = ended?.modelFile;
        if (ended?.leftOutOfHistory !== undefined || ended?.interrupted !== undefined) playedPartOfTheSuite = true;
      } else if (this.run?.history !== undefined) {
        this.joinTheStackCurve(root, analysis(), runFile, runs, replayAssets);
      }
    }

    if (persistsTraceOnly(this.settings)) {
      process.stderr.write(`\n${this.translate('run.tracePersisted')}\n`);
      return;
    }

    const { write, serve: serving } = reportDelivery(this.settings);
    if (write && this.settings.out !== undefined) {
      const target = path.resolve(this.cwd, this.settings.out);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, render(analysis()));
      // `file://${target}` is no URL on Windows: backslashes, and a space that cuts the link.
      const url = pathToFileURL(target).href;
      if (this.run === undefined) process.stderr.write(`\n${this.translate('run.reportWritten', { url })}\n`);
      if (this.settings.open && !serving) openInBrowser(url);
    }
    recordWrittenRun({
      cwd: this.cwd,
      root,
      ...(write && this.settings.out !== undefined ? { report: path.resolve(this.cwd, this.settings.out) } : {}),
      ...(model !== undefined ? { model } : {}),
      ...(playedPartOfTheSuite ? { partial: true } : {}),
    });
    if (serving) {
      const access = new ServerAccess();
      serveReport(
        withProjectRoutes(() => render(analyseProject(), choices()), choices, this.translate, undefined, machineReportsOf({ locale: projectLocale(this.cwd, process.env) })),
        (url) => {
          const opening = (): string => openingAddress(url, '/', access.ticket());
          process.stderr.write(`\n${this.translate('cli.reportServed', { url: process.stderr.isTTY ? opening() : url })}\n`);
          if (this.settings.open) openThrough(openingFile({ platform: process.platform, env: process.env, home: os.homedir() }, Number(new URL(url).port), '/'), opening(), openInBrowser);
        },
        {
          access,
          listening: {
            port: this.settings.port ?? userSettings().port ?? DEFAULT_PORT,
            onPortTaken: (taken, used) => process.stderr.write(`\n${this.translate('cli.portTaken', { taken: String(taken), used: String(used) })}\n`),
          },
          settings: (key, value) => {
            const problem = userSettingsFile().write(key, value);
            return problem === undefined ? undefined : describeProblem(problem, this.translate);
          },
        },
      );
    }

    await super.finished();
  }

  private async suitePlayed(): Promise<SuitePlayed> {
    if (this.run?.suitePlayed !== undefined) return this.run.suitePlayed;
    const project = { cwd: this.cwd, root: path.resolve(this.cwd, this.settings.root ?? '.'), ...(this.run?.features !== undefined ? { features: this.run.features } : {}) };
    return suitePlayedUnderTheProjectCommand(project, this.eventDataCollector.getTestCaseAttempts().map(identityOf));
  }

  private collectRuns(suitePlayed?: SuitePlayed): ScenarioRun[] {
    const records = indexedRecordsOf(executionLog);
    // Set by `run --stack`: every scenario of this process played on the same stacks.
    const { stack, filter, migration, notStrict, waysPlayed } = readRunVariables(process.env);
    const markMigrated = migrationMarker(migration);
    const context: RunContext = {
      startOf: (testCaseId) => this.circumstances.startOf(testCaseId),
      endedAt: Date.now(),
      ...(stack !== undefined ? { stack } : {}),
      ...(filter !== undefined ? { filter } : {}),
      ...(suitePlayed !== undefined ? { suitePlayed } : {}),
      ...(markMigrated !== undefined ? { markMigrated } : {}),
      sutCallsUnrecorded: executionLog.snapshotSutCallsUnrecorded(),
      ...(notStrict === true ? { notStrict } : {}),
      ...(waysPlayed === true ? {} : { playedOutsideRun: true as const }),
    };
    return finalAttempts(this.eventDataCollector.getTestCaseAttempts()).map((attempt) => scenarioRunOf(attempt, records, context));
  }

  /**
   * Joined by trace id. The SUT writes the trace; without its path or file, nothing is joined: the box view stays
   * alone rather than lie about a sequence it does not have.
   */
  private withSequences(runs: ScenarioRun[]): ScenarioRun[] {
    const tracePath = traceToJoin(this.settings.trace, this.cwd);
    if (tracePath === undefined) return runs;

    const resolved = path.resolve(this.cwd, tracePath);
    if (!fs.existsSync(resolved)) {
      process.stderr.write(`\n${this.translate('run.traceMissing', { path: resolved })}\n`);
      return runs;
    }

    const { spans } = readTrace(linesOfFile(resolved));
    const { unmaskedBecause } = maskTraceInPlace(resolved, this.withoutFolders);
    if (unmaskedBecause !== undefined) process.stderr.write(`\n${this.translate('run.traceUnmasked', { path: resolved, reason: unmaskedBecause })}\n`);
    const byTraceId = new Map(buildSequenceDiagrams(spans).map((diagram) => [diagram.traceId, diagram]));

    return runs.map((run) => {
      const sequence = run.traceId !== undefined ? byTraceId.get(run.traceId) : undefined;
      return sequence !== undefined ? { ...run, sequence } : run;
    });
  }
}
