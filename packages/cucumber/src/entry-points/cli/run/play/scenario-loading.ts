import { describeMistypedValues } from '../../../../configuration/project/schema/configuration-problems';
import { mistypedReportOptions } from '../../../../configuration/project/schema/report-options';
import { UnreadableFeature, gherkinProblem } from '../../../../support/failures/unreadable-feature';
import { RefusedInput } from '../../../../support/failures/refused-input';
import fs from 'node:fs';
import path from 'node:path';
import { narrowToPaths, plannedScenarios, selectScenarios, type RunSelection } from '../../../../configuration/project/run-filter';
import { writeRunVariables } from '../../../../configuration/project/run-variables';
import { configuresWorkers } from '../../../../report/generation/parallel-workers';
import { integrationConfig, withScenarioFilter, type RunConfiguration } from '../run-configuration';
import { cucumberProfilesOf, resolveFromProject, stepLoadingOf, withOnlyRunExecutionReport } from '../run-loader';
import { inModulePackage } from '../../../../authoring/source/module-package';
import type { RunContext } from './run-context';
import type { PreparedRun } from './run-preparation';
import { nothingToPlay, refusalOf, refused, type RunRefusal } from './run-refusal';

export interface LoadedScenarios {
  readonly runConfiguration: RunConfiguration;
  readonly selection: RunSelection;
}

/** Read and narrowed before anything is raised: a run that plays nothing must not cost minutes of start-up. */
export async function loadScenarios(prepared: PreparedRun, context: RunContext): Promise<LoadedScenarios | RunRefusal> {
  const { options, console, translate, host } = context;
  const cucumber = { ...prepared.cucumber, loadSources: readableFeatures(refusedByCucumber(prepared.cucumber.loadSources)) };
  try {
    let runConfiguration = await cucumberConfigurationOf(prepared, context);
    // Refused here and not only by the formatter, which Cucumber creates once the environment is up.
    const mistyped = mistypedReportOptions(runConfiguration.formats.options);
    if (mistyped.length > 0) return refused(describeMistypedValues(mistyped, translate, '--format-options'));
    if (configuresWorkers(runConfiguration.runtime)) return refused(translate('run.parallelRefused'));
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
    if ((await plannedScenarios(cucumber.loadSources, runConfiguration.sources)) === 0) return nothingToPlay(translate('run.nothingToRun'));
    return { runConfiguration, selection };
  } catch (error) {
    return refusalOf(error);
  }
}

type LoadSources = PreparedRun['cucumber']['loadSources'];

// Cucumber gives back what it cannot parse beside what it can, and plays the rest: refused before anything is raised.
function readableFeatures(load: LoadSources): LoadSources {
  return async (...given) => {
    const sources = await load(...given);
    if (sources.errors.length > 0) throw new UnreadableFeature(sources.errors.map((error) => gherkinProblem(error.uri, error)));
    return sources;
  };
}

// Cucumber throws plain errors for what the user wrote: a configuration it cannot load, a tag expression it cannot parse.
function refusedByCucumber<Given extends unknown[], Read>(read: (...given: Given) => Promise<Read>): (...given: Given) => Promise<Read> {
  return async (...given) => {
    try {
      return await read(...given);
    } catch (error) {
      throw new RefusedInput(error instanceof Error ? error.message : String(error));
    }
  };
}

async function cucumberConfigurationOf(prepared: PreparedRun, context: RunContext): Promise<RunConfiguration> {
  const { options, host } = context;
  const { loadConfiguration } = prepared.cucumber;
  const profiles = cucumberProfilesOf(options.profile);
  const { runConfiguration } = await refusedByCucumber(loadConfiguration)({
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

function providedConfigurationOf({ project, output }: PreparedRun, { host }: RunContext): ReturnType<typeof integrationConfig> {
  const { base, config } = project;
  return integrationConfig({
    base: path.resolve(base),
    reports: output.reports,
    hasDrivers: fs.existsSync(path.resolve(base, 'semantics/drivers.ts')),
    ...(config.sequenceTrace !== undefined ? { sequenceTrace: config.sequenceTrace } : {}),
    ownConfiguration: project.suiteConfiguration !== undefined,
    loading: stepLoadingOf({ tsNodeResolvable: resolveFromProject(host.cwd, 'ts-node/register') !== undefined, stepsInModulePackage: inModulePackage(base) }),
  });
}
