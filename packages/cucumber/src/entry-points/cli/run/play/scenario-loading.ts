import fs from 'node:fs';
import path from 'node:path';
import { historyStackOf, narrowToPaths, plannedScenarios, selectScenarios, suitePlayedBy, type RunSelection, type SuitePlayed } from '../../../../configuration/project/run-filter';
import { writeRunVariables } from '../../../../configuration/project/run-variables';
import { declaredRoutesSourceOf } from '../../../../model/facts/project/route-inventory';
import { LIVE_SCENARIOS_VARIABLE } from '../../../server/runs/delegated-run';
import { configuresWorkers } from '../../../../report/generation/parallel-workers';
import { integrationConfig, playedSourcesOf, withScenarioFilter, type RunConfiguration } from '../run-configuration';
import { cucumberProfilesOf, inModulePackage, resolveFromProject, stepLoadingOf, withOnlyRunExecutionReport } from '../run-loader';
import type { RunContext } from './run-context';
import type { PreparedRun } from './run-preparation';
import { refusalOf, type RunRefusal } from './run-refusal';

export interface LoadedScenarios {
  readonly runConfiguration: RunConfiguration;
  readonly selection: RunSelection;
}

/** Read and narrowed before anything is raised: a run that plays nothing must not cost minutes of start-up. */
export async function loadScenarios(prepared: PreparedRun, context: RunContext): Promise<LoadedScenarios | RunRefusal> {
  const { options, console, translate, host } = context;
  const { cucumber } = prepared;
  try {
    let runConfiguration = await cucumberConfigurationOf(prepared, context);
    if (configuresWorkers(runConfiguration.runtime)) return { refusal: translate('run.parallelRefused') };
    runConfiguration.formats.files = withOnlyRunExecutionReport(runConfiguration.formats.files, prepared.output.reports.stream);
    // Replaced, not merged: Cucumber adds provided paths to the configuration's own.
    const byPaths = await narrowToPaths(cucumber.loadSources, runConfiguration.sources, prepared.scope.targets);
    if (byPaths !== undefined) {
      runConfiguration.sources = byPaths.sources;
      console.out(
        translate('run.paths', {
          paths: options.targets.join(', '),
          count: byPaths.played,
          declared: byPaths.declared,
        }),
      );
    }
    const selection = selectScenarios(prepared.scope.stack?.tags, options.tags, options.allScenarios);
    // A run started again from the served report must not keep the previous run's filter.
    writeRunVariables(host.environment, { filter: undefined });
    const filtered = await withScenarioFilter(cucumber, runConfiguration, selection.filter, console, translate);
    writeRunVariables(host.environment, { filter: filtered.filter });
    runConfiguration = filtered.runConfiguration;
    if ((await plannedScenarios(cucumber.loadSources, runConfiguration.sources)) === 0) return { refusal: translate('run.nothingToRun') };
    return { runConfiguration, selection };
  } catch (error) {
    return refusalOf(error);
  }
}

async function cucumberConfigurationOf(prepared: PreparedRun, context: RunContext): Promise<RunConfiguration> {
  const { options, host } = context;
  const { loadConfiguration } = prepared.cucumber;
  const profiles = cucumberProfilesOf(options.profile);
  const { runConfiguration } = await loadConfiguration({
    // Cucumber joins it to the cwd, absolute or not. The project runs its suite from its own
    // directory (`--config <suite>/cucumber.mjs`), so the configuration's paths are relative to it.
    file: prepared.project.suiteConfiguration !== undefined ? path.relative(host.cwd, prepared.project.suiteConfiguration) : false,
    ...(profiles !== undefined ? { profiles } : {}),
    provided: providedConfigurationOf(prepared, context) as Parameters<typeof loadConfiguration>[0] extends { provided?: infer Provided }
      ? Provided
      : never,
  });
  return runConfiguration;
}

function suitePlayedSaidBy(scope: PreparedRun['scope'], profile: string | undefined): { suitePlayed?: SuitePlayed } {
  const suitePlayed = suitePlayedBy({ ...scope, profiled: (cucumberProfilesOf(profile) ?? []).length > 0 });
  return suitePlayed === undefined ? {} : { suitePlayed };
}

// Undeclared, the formatter finds the usual source itself, as under the project's own command, and a front none.
function routesDeclaredBy(cwd: string, option: string | undefined): { routes?: string } {
  const routes = declaredRoutesSourceOf(cwd, option);
  return routes === undefined ? {} : { routes };
}

function providedConfigurationOf({ project, scope, output }: PreparedRun, { options, host }: RunContext): ReturnType<typeof integrationConfig> {
  const { base, config } = project;
  return integrationConfig({
    base: path.resolve(base),
    reports: output.reports,
    hasDrivers: fs.existsSync(path.resolve(base, 'semantics/drivers.ts')),
    liveScenarios: host.environment[LIVE_SCENARIOS_VARIABLE] === '1',
    ...(config.sequenceTrace !== undefined ? { sequenceTrace: config.sequenceTrace } : {}),
    ownConfiguration: project.suiteConfiguration !== undefined,
    loading: stepLoadingOf({ tsNodeResolvable: resolveFromProject(host.cwd, 'ts-node/register') !== undefined, stepsInModulePackage: inModulePackage(base) }),
    partial: scope.narrowed,
    ...suitePlayedSaidBy(scope, options.profile),
    end: {
      keepsSuiteModel: output.keepsSuiteModel,
      suiteModelHere: output.suiteModelHere,
      history: historyStackOf(scope.partial, scope.stack),
      played: playedSourcesOf(path.resolve(base)),
      ...routesDeclaredBy(host.cwd, options.routes.httpRoutes),
      ...(options.routes.httpExclude !== undefined ? { routesExclude: options.routes.httpExclude } : {}),
    },
  });
}
