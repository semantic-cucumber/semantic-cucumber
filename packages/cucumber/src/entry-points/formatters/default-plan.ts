import path from 'node:path';
import { Writable } from 'node:stream';
import { findFeatureFiles } from '../../analysis/sources/feature-corpus';
import { suitePlayedAmong, type SuitePlayed } from '../../configuration/project/run-filter';
import type { ScenarioIdentity } from '../../vocabulary/scenario-identity';

/** Where the project is played from, and the features its analysis reads. */
export interface PlayedProject {
  readonly cwd: string;
  readonly root: string;
  readonly features?: string;
}

/**
 * Under the project's own command the formatter is given neither the paths nor the tags of the invocation, only the
 * scenarios played. The suite is then the features the analysis reads, less the scenarios the project's default
 * Cucumber configuration always leaves out: a run that played them all played the whole suite, whatever folder its
 * command names. A plan that cannot be read tells nothing, and the run is then written as a part: it joins no history
 * it may not belong to.
 */
export async function suitePlayedUnderTheProjectCommand(project: PlayedProject, played: readonly ScenarioIdentity[]): Promise<SuitePlayed> {
  try {
    return suitePlayedAmong(await scenariosOfTheSuite(project), played.map((scenario) => scenarioAt(scenario.feature, scenario.line)));
  } catch {
    return 'part';
  }
}

async function scenariosOfTheSuite({ cwd, root, features }: PlayedProject): Promise<string[]> {
  const { loadConfiguration, loadSources } = await import('@cucumber/cucumber/api');
  // Cucumber warns of the configuration it validates: it did so when the run started, and must not twice.
  const environment = { cwd, stderr: new Writable({ write: (_chunk, _encoding, done) => done() }) };
  const { runConfiguration } = await loadConfiguration({}, environment);
  const paths = findFeatureFiles(path.resolve(root, features ?? '.')).map((file) => path.relative(cwd, file));
  const { plan, errors } = await loadSources({ ...runConfiguration.sources, paths }, environment);
  if (errors.length > 0) throw new Error('A feature of the suite cannot be read.');
  return plan.map((scenario) => scenarioAt(scenario.uri, scenario.location.line));
}

function scenarioAt(feature: string, line: number): string {
  return `${feature.split(path.sep).join('/')}:${line}`;
}
