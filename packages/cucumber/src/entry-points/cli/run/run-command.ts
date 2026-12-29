import { RUN_REMARK_KEYS } from '../../formatters/run-remark';
import { describeProblem } from '../commands/config-command';
import { internalErrorMessage } from '../command-outcome';
import { describedFailure } from '../described-failure';
import { RunEnding } from './play/run-ending';
import { ServiceUnavailable } from '../../../support/failures/service-unavailable';
import { EXIT_CODE, mostSevere, type ExitCode } from '../exit-code';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { MessageKey, Translate } from '../../../i18n';
import { loadRunConfig } from '../../../configuration/project/run-config';
import { playsAllStacks } from '../../../configuration/project/run-stacks';
import { isPartialRun, leavesTheSuiteModel } from '../../../configuration/project/run-filter';
import { viewServedAfterRun } from './served-view';
import { migrationProgress } from '../../../model/judgements/project/migration/migration';
import { shownPath } from '../../../configuration/project/shown-path';
import { ReportsLayout } from '../../../configuration/project/reports-layout';
import type { Browser } from '../../server/serve';
import { runVerdict } from './run-verdict';
import { stackMoveVerdict } from './stacks/stack-move';
import { LIBRARY_VERSION } from '../../../support/library-version';
import { launchOf } from '../../../workspace/registry/project-launch';
import type { ProjectView } from '../../server/project-site';
import { confideIfServed, serveProject } from '../../server/serve-project';
import type { ProjectsAccess } from '../../../workspace/registry/user-registry';
import { DEFAULT_PORT, servedPort, type UserSettingsFile } from '../../../configuration/user/user-settings';
import { withoutCucumberGlobWarning } from '../quiet-warnings';
import type { Console } from '../console';
import { hubDependencies } from '../hub-dependencies';
import { integrationRootOf } from '../options';
import type { RunOptions } from './run-options';
import type { RunContext } from './play/run-context';
import { processHost } from './play/run-host';
import { isRefusal, type RunRefusal } from './play/run-refusal';
import { prepareRun } from './play/run-preparation';
import { loadScenarios } from './play/scenario-loading';
import { RunSession } from './play/run-session';
import { playScenarios, type PlayedRun } from './play/scenario-play';
import { announceMatrix, announceStack, showStackOutcomes } from './stacks/matrix-console';
import { writeMatrixModel, writeMatrixReport, writeMergedRun } from './stacks/matrix-output';
import { playsAStackOfAMatrix } from '../../../configuration/project/run-variables';
import { refusalOfDeclarations } from '../refused-declarations';
import { undeclaredIdOf } from '../../../workspace/registry/identity/project-identity';
import { forwardedOptionsOf, matrixOf, StackPlayer } from './stacks/run-matrix';
import type { Prompter } from '../generate/questions';
import { settledIdentity } from './identity/settled-identity';
import { suiteAnalysis } from './run-configuration';

/** The outside world a run reaches once its report is written: the browser, the user's files. */
interface RunWorld {
  readonly browser: Browser;
  readonly settings: UserSettingsFile;
  readonly projects: ProjectsAccess;
  /** None where nobody can answer: an editor, a script. */
  readonly prompter: (() => Promise<Prompter>) | undefined;
}

/**
 * `run`: plays the suite, then — served, in a terminal — hands its report to the one server, after the
 * environment is torn down: the served report reads a persisted trace, the app no longer needs to run.
 */
export async function runIntegration(options: RunOptions, console: Console, translate: Translate<MessageKey>, world: RunWorld): Promise<ExitCode> {
  process.emitWarning = withoutCucumberGlobWarning(process.emitWarning.bind(process)) as typeof process.emitWarning;
  if (options.reuseEnv && playsAllStacks(options.stack)) {
    console.err(translate('run.reuseEnvAllStacks'));
    return EXIT_CODE.refused;
  }
  const context: RunContext = { options, console, translate, host: processHost() };
  if (!(await settledIdentity({ options, cwd: context.host.cwd, console, translate, projects: world.projects, prompter: world.prompter }))) return EXIT_CODE.refused;
  const ending = RunEnding.watch(() => console.err(translate('run.leftWithoutResult')));
  const play = playsAllStacks(options.stack) ? runEveryStack : playAndDeliver;
  return play(context, world, ending).finally(() => ending.release());
}

async function playAndDeliver(context: RunContext, world: RunWorld, ending: RunEnding): Promise<ExitCode> {
  const { translate } = context;
  const { code, runs, succeeded, testRunHookFailed, page, playedPart } = await playIntegration(context, ending);
  ending.hasResult(code);
  if (page === undefined || !fs.existsSync(page) || runs === undefined) return code;
  const readyFor = stackMoveVerdict(migrationProgress(runs), translate);
  await finishRun(context, world, page, playedPart === true, (url) => runVerdict(runs, url, translate, { readyFor, ...(succeeded === undefined ? {} : { succeeded }), testRunHookFailed: testRunHookFailed === true }));
  return code;
}

/** The run has its result, which a server that does not start must not hide: said, and the run's code stands. */
async function finishRun(context: RunContext, world: RunWorld, page: string, playedPart: boolean, verdictFor: (url: string) => string): Promise<void> {
  const { console, translate } = context;
  let verdictSaid = false;
  try {
    await deliverReport(context, world, page, playedPart, (url) => {
      verdictSaid = true;
      return verdictFor(url);
    });
  } catch (error) {
    console.err(error instanceof ServiceUnavailable ? error.message : (describedFailure(error, translate) ?? internalErrorMessage(error, translate)));
    if (!verdictSaid) console.out(`\n${verdictFor(pathToFileURL(page).href)}`);
  }
}

/**
 * The end of every run, once its page is written: served, the one server shows it; written only, a server already
 * listening is handed it all the same — unless the run is one stack of a matrix —, `--open` opens the file, and the
 * verdict ends with the file's link.
 */
async function deliverReport(context: RunContext, world: RunWorld, page: string, playedPart: boolean, verdictFor: (url: string) => string): Promise<void> {
  const { options, console } = context;
  if (!options.noServe) {
    await serveReportOf(context, world, viewServedAfterRun(playedPart), verdictFor);
    return;
  }
  if (!playsAStackOfAMatrix(context.host.environment)) {
    const port = servedPort(options.port, world.settings.read().settings);
    await confideIfServed(launchOf(process.cwd(), { ...options.sources, ...options.routes }), world.browser, typeof port === 'number' ? port : DEFAULT_PORT, LIBRARY_VERSION).catch(() => undefined);
  }
  const url = pathToFileURL(page).href;
  if (options.open) world.browser.open(url);
  console.out(`\n${verdictFor(url)}`);
}

/**
 * Hands the project's written report to the one server, opening it only when `--open` asks. After a run, the served
 * URL ends its verdict: the one link, last.
 */
function serveReportOf(context: RunContext, world: RunWorld, page: ProjectView, verdictFor?: (url: string) => string): Promise<void> {
  const { options, console, translate } = context;
  const port = servedPort(options.port, world.settings.read().settings);
  // After a run, the server's notes read inside its Report section; that the page was confided is no news to it.
  const notes: Console = verdictFor === undefined ? console : { out: (line) => console.out(`  ${line}`), err: console.err };
  return serveProject(
    launchOf(process.cwd(), { ...options.sources, ...options.routes }),
    page,
    options.open,
    hubDependencies(typeof port === 'number' ? port : DEFAULT_PORT, world.browser, world.settings, world.projects, translate, notes, (url) => {
      if (verdictFor === undefined) {
        console.out(`\n${translate('cli.reportServed', { url })}\n`);
        return;
      }
      console.out(`\n${verdictFor(url)}`);
    }),
  );
}

async function playIntegration(context: RunContext, ending: RunEnding): Promise<PlayedRun> {
  const { console } = context;
  const prepared = await prepareRun(context);
  if (isRefusal(prepared)) return refused(prepared, console);
  const loaded = await loadScenarios(prepared, context);
  if (isRefusal(loaded)) return refused(loaded, console);
  const session = await RunSession.open({ ...prepared.environment, partial: prepared.scope.partial }, context);
  ending.onRelease(() => session.release());
  // `up` and health live inside the try: a startup failure must trigger the finally's `down`, or a half-built
  // environment leaks.
  let played: PlayedRun = { code: EXIT_CODE.internalError };
  try {
    await session.raiseEnvironment();
    played = await session.takeOver(() => playScenarios(prepared, loaded, session, context));
  } catch (error) {
    played = { code: session.reportFailure(error) };
  } finally {
    session.ended(played.code);
    ending.hasResult(played.code);
    await session.close(prepared.output.reports.stream);
  }
  return played;
}

function refused(refusal: RunRefusal, console: Console): PlayedRun {
  console.err(refusal.refusal);
  return { code: refusal.code };
}

/**
 * `run --stack all`: each stack of the matrix in a run of its own, then one report where
 * each scenario says how it went on each stack. Ends with the most severe code of its runs.
 */
async function runEveryStack(context: RunContext, world: RunWorld, ending: RunEnding): Promise<ExitCode> {
  const { options, console, translate } = context;
  const config = loadRunConfig(process.cwd());
  const refusedByTheFile = refusalOfDeclarations(config, translate, undeclaredIdOf(integrationRootOf(options.sources)));
  if (refusedByTheFile !== undefined) {
    console.err(refusedByTheFile);
    return EXIT_CODE.refused;
  }
  const port = servedPort(options.port, world.settings.read().settings);
  if (typeof port !== 'number') {
    console.err(describeProblem(port, translate));
    return EXIT_CODE.refused;
  }
  const base = integrationRootOf(options.sources);
  const stacks = matrixOf(config);
  if (isRefusal(stacks)) {
    console.err(stacks.refusal);
    return stacks.code;
  }
  const reports = ReportsLayout.ofRun(context.host.cwd, options.sources.reports, config.reports);
  announceMatrix(stacks, base, context);
  const played = await new StackPlayer(reports, forwardedOptionsOf(options), announceStack(context)).playAll(stacks);
  const code = mostSevere(played.map((run) => run.code));
  ending.hasResult(code);
  if (code === EXIT_CODE.interrupted) {
    console.err(translate('run.matrixInterrupted', { stacks: shownPath(reports.stacksFolder, context.host.cwd) }));
    return code;
  }
  showStackOutcomes(played, context);
  // A stack whose point was not kept said it to its log, unseen.
  for (const line of Object.values(RUN_REMARK_KEYS).map((key) => translate(key))) if (played.some((run) => run.log().includes(line))) console.err(line);
  const merged = writeMergedRun(played, reports);
  console.out('');
  const analysis = suiteAnalysis(base, reports.runFile);
  writeMatrixModel(base, reports, analysis, context, leavesTheSuiteModel(isPartialRun(options.targets, options.tags), reports.folder, ReportsLayout.ofSuite(context.host.cwd, config.reports).folder));
  const page = writeMatrixReport(base, reports, merged, analysis, options);
  const succeeded = played.every((run) => run.succeeded);
  const testRunHookFailed = played.some((run) => run.testRunHookFailed);
  await finishRun(context, world, page, isPartialRun(options.targets, options.tags), (url) => runVerdict(merged.runs, url, translate, { stacks: played.length, succeeded, testRunHookFailed }));
  return code;
}
