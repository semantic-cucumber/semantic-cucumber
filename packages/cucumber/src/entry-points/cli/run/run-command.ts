import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { MessageKey, Translate } from '../../../i18n';
import { loadRunConfig } from '../../../configuration/project/run-config';
import { playsAllStacks } from '../../../configuration/project/run-stacks';
import { isPartialRun, leavesTheSuiteModel } from '../../../configuration/project/run-filter';
import { viewServedAfterRun } from './served-view';
import { migrationProgress } from '../../../model/judgements/project/migration/migration';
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
import { forwardedOptionsOf, matrixOf, playsAStackOfAMatrix, StackPlayer } from './stacks/run-matrix';
import { suiteAnalysis } from './run-configuration';
import { machineStoreIsNewer } from '../../../workspace/history/run-history';

/** The outside world a run reaches once its report is written: the browser, the user's files. */
interface RunWorld {
  readonly browser: Browser;
  readonly settings: UserSettingsFile;
  readonly projects: ProjectsAccess;
}

/**
 * `run`: plays the suite, then — served, in a terminal — hands its report to the one server, after the
 * environment is torn down: the served report reads a persisted trace, the app no longer needs to run.
 */
export async function runIntegration(options: RunOptions, console: Console, translate: Translate<MessageKey>, world: RunWorld): Promise<number> {
  process.emitWarning = withoutCucumberGlobWarning(process.emitWarning.bind(process)) as typeof process.emitWarning;
  if (options.reuseEnv && playsAllStacks(options.stack)) {
    console.err(translate('run.reuseEnvAllStacks'));
    return 1;
  }
  const context: RunContext = { options, console, translate, host: processHost() };
  if (playsAllStacks(options.stack)) return runEveryStack(context, world);
  const { code, runs, succeeded, testRunHookFailed, page, playedPart } = await playIntegration(context);
  if (page === undefined || !fs.existsSync(page) || runs === undefined) return code;
  const readyFor = stackMoveVerdict(migrationProgress(runs), translate);
  await finishRun(context, world, page, playedPart === true, (url) => runVerdict(runs, url, translate, { readyFor, ...(succeeded === undefined ? {} : { succeeded }), testRunHookFailed: testRunHookFailed === true }));
  return code;
}

/**
 * The end of every run, once its page is written: served, the one server shows it; written only, a server already
 * listening is handed it all the same — unless the run is one stack of a matrix —, `--open` opens the file, and the
 * verdict ends with the file's link.
 */
async function finishRun(context: RunContext, world: RunWorld, page: string, playedPart: boolean, verdictFor: (url: string) => string): Promise<void> {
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

async function playIntegration(context: RunContext): Promise<PlayedRun> {
  const { console } = context;
  const prepared = await prepareRun(context);
  if (isRefusal(prepared)) return refused(prepared, console);
  const loaded = await loadScenarios(prepared, context);
  if (isRefusal(loaded)) return refused(loaded, console);
  const session = await RunSession.open({ ...prepared.environment, partial: prepared.scope.partial }, context);
  // `up` and health live inside the try: a startup failure must trigger the finally's `down`, or a half-built
  // environment leaks.
  let played: PlayedRun = { code: 1 };
  try {
    await session.raiseEnvironment();
    played = await session.takeOver(() => playScenarios(prepared, loaded, session, context));
  } catch (error) {
    session.reportFailure(error);
  } finally {
    await session.close(prepared.output.reports.stream);
  }
  return played;
}

function refused(refusal: RunRefusal, console: Console): PlayedRun {
  console.err(refusal.refusal);
  return { code: 1 };
}

/**
 * `run --stack all`: each stack of the matrix in a run of its own, then one report where
 * each scenario says how it went on each stack. Fails if one of the runs did.
 */
async function runEveryStack(context: RunContext, world: RunWorld): Promise<number> {
  const { options, console, translate } = context;
  const config = loadRunConfig(process.cwd());
  const base = integrationRootOf(options.sources);
  const stacks = matrixOf(config);
  if (isRefusal(stacks)) {
    console.err(stacks.refusal);
    return 1;
  }
  const reports = ReportsLayout.ofRun(context.host.cwd, options.sources.reports, config.reports);
  announceMatrix(stacks, base, context);
  const played = await new StackPlayer(reports, forwardedOptionsOf(options), announceStack(context)).playAll(stacks);
  showStackOutcomes(played, context);
  // Each stack's run said it to its log, unseen.
  if (!isPartialRun(options.targets, options.tags) && machineStoreIsNewer()) console.err(translate('run.storeNewer'));
  const merged = writeMergedRun(played, reports);
  console.out('');
  const analysis = suiteAnalysis(base);
  writeMatrixModel(base, reports, analysis, context, leavesTheSuiteModel(isPartialRun(options.targets, options.tags), reports.folder, ReportsLayout.ofSuite(context.host.cwd, config.reports).folder));
  const page = writeMatrixReport(base, reports, merged, analysis, options);
  const succeeded = played.every((run) => run.succeeded);
  const testRunHookFailed = played.some((run) => run.testRunHookFailed);
  await finishRun(context, world, page, isPartialRun(options.targets, options.tags), (url) => runVerdict(merged.runs, url, translate, { stacks: played.length, succeeded, testRunHookFailed }));
  return succeeded ? 0 : 1;
}
