import fs from 'node:fs';
import path from 'node:path';
import { plannedScenarioNames } from '../../../../configuration/project/run-filter';
import { writeRunVariables } from '../../../../configuration/project/run-variables';
import type { ScenarioRun } from '../../../../model/facts/run/execution';
import { fetchServedRoutes, servedRoutesNotice } from '../../../../model/facts/project/route-inventory';
import { readRunFile, readTestRunHookFailed } from '../../../../model/facts/run/run-file';
import { libraryPackageRoot } from '../../../../support/library-root';
import { trimFailureMessage } from '../../../formatters/failure-trim';
import { TestRunHooks } from '../../../formatters/test-run-hooks';
import { announceRunEnd, migrationOutcome, prepareTypeScript, suiteAnalysis, withWayVariants } from '../run-configuration';

type PlayedConfiguration = Awaited<ReturnType<typeof withWayVariants>>['configuration'];
import type { RunContext } from './run-context';
import type { PreparedRun } from './run-preparation';
import type { RunSession } from './run-session';
import type { LoadedScenarios } from './scenario-loading';

/** How a run ended: its exit code, and the scenarios it played when it got that far — what the verdict counts. */
export interface PlayedRun {
  readonly code: number;
  readonly runs?: readonly ScenarioRun[];
  /** Cucumber's own outcome, which a hook failing outside every scenario turns false with no scenario failed. */
  readonly succeeded?: boolean;
  readonly testRunHookFailed?: boolean;
  /** The page the formatter wrote, when the run got as far as its scenarios. */
  readonly page?: string;
  /** Paths, tags or a stack narrower than the default one: the run played part of the suite. */
  readonly playedPart?: boolean;
}

export async function playScenarios(prepared: PreparedRun, loaded: LoadedScenarios, session: RunSession, context: RunContext): Promise<PlayedRun> {
  await noticeServedRoutes(context);
  markForTheSuite(loaded, context);
  const configuration = await configurationToPlay(prepared, loaded, session, context);
  // Read before the run replaces it: the last durations weigh this run's scenarios.
  const previousRuns = previousRunsOf(prepared.output.reports.runFile);
  const planned = await plannedScenarioNames(prepared.cucumber.loadSources, configuration.sources);
  const success = await session.playScenarios(planned, previousRuns, () => playUnlessAHookStopsIt(prepared, configuration, context.host.cwd));
  return runOutcomeOf(prepared, loaded, { ...context, console: session.closingConsole }, success);
}

/** A BeforeAll that fails throws before Cucumber 12, and only reports itself from then on: the run stops the same. */
async function playUnlessAHookStopsIt({ cucumber }: PreparedRun, configuration: PlayedConfiguration, cwd: string): Promise<boolean> {
  const testRunHooks = new TestRunHooks();
  const { success } = await cucumber.runCucumber(configuration, {}, testRunHooks.listen);
  if (!testRunHooks.stoppedTheRun) return success;
  const libraryRoot = libraryPackageRoot();
  throw new Error(testRunHooks.failures.map((message) => (libraryRoot === undefined ? message : trimFailureMessage(message, libraryRoot, cwd))).join('\n'));
}

/** Read while the application runs: the report and the server read the kept copy once it is stopped. */
async function noticeServedRoutes({ options, console, translate, host }: RunContext): Promise<void> {
  const servedRoutes = servedRoutesNotice(await fetchServedRoutes(host.cwd, options.routes.httpRoutes), translate);
  if (servedRoutes !== undefined) console.err(servedRoutes);
}

/** The suite as Cucumber plays it: its TypeScript ready, each way of doing a scenario as a variant of its own. */
async function configurationToPlay(
  prepared: PreparedRun,
  loaded: LoadedScenarios,
  session: RunSession,
  { console, translate }: RunContext,
): Promise<PlayedConfiguration> {
  await prepareTypeScript(loaded.runConfiguration.support.importPaths ?? []);
  const { base, config } = prepared.project;
  const variants = await withWayVariants(
    prepared.cucumber,
    loaded.runConfiguration,
    path.resolve(base),
    config.ways ?? 'coverage',
    console,
    translate,
  );
  session.discardAfterRun(variants.directory);
  return variants.configuration;
}

/** What the suite reads back as it plays: whether it observes each step, which scenarios are already migrated. */
function markForTheSuite({ selection, runConfiguration }: LoadedScenarios, { options, console, translate, host }: RunContext): void {
  writeRunVariables(host.environment, {
    migration: selection.migration,
    observe: options.observe,
    notStrict: runConfiguration.runtime.strict === false ? true : undefined,
    waysPlayed: true,
  });
  if (selection.migration !== undefined) console.out(translate('run.allScenarios', { tags: selection.migration }));
  if (options.observe) console.out(translate('run.observe'));
}

/**
 * One command produces trace and model, so they cannot diverge: a model rebuilt from an old run showed static↔runtime
 * duplicates.
 */
function runOutcomeOf(prepared: PreparedRun, loaded: LoadedScenarios, closing: RunContext, success: boolean): PlayedRun {
  const { options, console, translate } = closing;
  const { base } = prepared.project;
  const { reports, keepsSuiteModel, suiteModelHere } = prepared.output;
  announceRunEnd({ base, reports, analysis: suiteAnalysis(base), keepsSuiteModel, suiteModelHere }, options, console, translate);
  const runFile = prepared.output.reports.runFile;
  const code = loaded.selection.migration !== undefined ? migrationOutcome(runFile, console, translate) : success ? 0 : 1;
  const written = fs.existsSync(runFile);
  return {
    code,
    succeeded: success,
    page: prepared.output.reports.page,
    playedPart: prepared.scope.narrowed,
    ...(written ? { runs: readRunFile(runFile), testRunHookFailed: readTestRunHookFailed(runFile) } : {}),
  };
}

/** The scenarios of the last run; none when there was none, or its file is unreadable — an estimate is not worth failing for. */
function previousRunsOf(runFile: string): readonly ScenarioRun[] {
  try {
    return fs.existsSync(runFile) ? readRunFile(runFile) : [];
  } catch {
    return [];
  }
}
