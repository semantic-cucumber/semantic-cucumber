import { secretNamesRefusal } from '../../../../configuration/project/secret-names';
import fs from 'node:fs';
import path from 'node:path';
import type { MessageKey, Translate } from '../../../../i18n';
import { loadRunConfig } from '../../../../configuration/project/run-config';
import { isPartialRun, leavesTheSuiteModel, selectScenarios } from '../../../../configuration/project/run-filter';
import { resolveStack, stackNarrowsTheSuite, type ResolvedStack } from '../../../../configuration/project/run-stacks';
import { resolveRunTargets } from '../../../../configuration/project/run-targets';
import { shownPath } from '../../../../configuration/project/shown-path';
import { servedPort } from '../../../../configuration/user/user-settings';
import { userSettings } from '../../../../configuration/user/user-settings-access';
import { declaredApplication } from '../../../../workspace/registry/applications/project-application';
import { projectName } from '../../../../workspace/registry/project-name';
import { describeProblem } from '../../commands/config-command';
import { refreshedSemanticTypesLine } from '../../commands/types-command';
import { composeNamesItself, composeProjectName } from '../../environment/environment-identity';
import { declaredVariables } from '../../environment/run-environment';
import { integrationRootOf } from '../../options';
import type { RunOptions } from '../run-options';
import { mountRefusal, mountVariables, type MountVariables } from '../mount-variables';
import { applyProcessVariables, runProcessVariables, type ProcessVariables } from './process-variables';
import { hasFeatureFiles } from '../run-configuration';
import { cucumberProfilesOf, profilesWithoutConfiguration, suiteConfigurationFile } from '../run-loader';
import { writeRunVariables } from '../../../../configuration/project/run-variables';
import type { EnvironmentFacts } from './environment-plan';
import type { RunContext } from './run-context';
import { ReportsLayout } from '../../../../configuration/project/reports-layout';
import { refusalOf, isRefusal, type RunRefusal } from './run-refusal';

type RunFileConfig = ReturnType<typeof loadRunConfig>;
type CucumberApi = typeof import('@cucumber/cucumber/api');

export interface RunProject {
  readonly config: RunFileConfig;
  readonly base: string;
  /** The project's own Cucumber configuration, when it has one. */
  readonly suiteConfiguration: string | undefined;
}

export interface RunScope {
  readonly targets: string[];
  readonly stack: ResolvedStack | undefined;
  /** Part of the suite, by paths or by tags: no point in the history, no timings. */
  readonly partial: boolean;
  /** Part of the suite, by paths, by tags or by the stack's own expression. */
  readonly narrowed: boolean;
}

export interface RunOutput {
  readonly reports: ReportsLayout;
  readonly keepsSuiteModel: boolean;
  /** It writes where the suite's model lives. */
  readonly suiteModelHere: boolean;
}

export interface PreparedRun {
  readonly project: RunProject;
  readonly scope: RunScope;
  readonly output: RunOutput;
  readonly environment: EnvironmentFacts;
  readonly cucumber: CucumberApi;
}

export async function prepareRun(context: RunContext): Promise<PreparedRun | RunRefusal> {
  const { options, console, translate, host } = context;
  const config = loadRunConfig(host.cwd);
  const base = integrationRootOf(options.sources);
  const projectRefusal = projectRefusalOf(config, base, translate);
  if (projectRefusal !== undefined) return projectRefusal;
  const typesRefreshed = refreshedSemanticTypesLine(base, translate);
  if (typesRefreshed !== undefined) console.out(typesRefreshed);
  const cucumber = await import('@cucumber/cucumber/api');
  const scope = runScopeOf(config, options, base, host.cwd);
  if (isRefusal(scope)) return scope;
  const refusedMount = mountRefusal(config.mocks, translate);
  if (refusedMount !== undefined) return { refusal: refusedMount };
  const refusedSecretNames = secretNamesRefusal(config.secrets, translate);
  if (refusedSecretNames !== undefined) return { refusal: refusedSecretNames };
  const mounts = mountVariables(config.mocks);
  const variables = exportRunVariables({ config, base, stack: scope.stack, mounts }, context);
  const givenPort = servedPort(options.port, userSettings());
  if (typeof givenPort !== 'number') return { refusal: describeProblem(givenPort, translate) };
  const reports = ReportsLayout.ofRun(host.cwd, options.sources.reports, config.reports);
  prepareReportsFolder(reports.folder, config.sequenceTrace);
  const suiteConfiguration = suiteConfigurationFile(base);
  if (profilesWithoutConfiguration(cucumberProfilesOf(options.profile), suiteConfiguration)) {
    return {
      refusal: translate('run.profileWithoutConfiguration', {
        profiles: options.profile ?? '',
        base: shownPath(path.resolve(base)),
      }),
    };
  }
  const output = {
    reports,
    keepsSuiteModel: leavesTheSuiteModel(scope.narrowed, reports.folder, ReportsLayout.ofSuite(host.cwd, config.reports).folder),
    suiteModelHere: leavesTheSuiteModel(true, reports.folder, ReportsLayout.ofSuite(host.cwd, config.reports).folder),
  };
  const environment = {
    env: config.env,
    base,
    reports: reports.folder,
    stack: scope.stack,
    mounts,
    runVariables: variables.values,
    fresh: options.fresh,
    reuse: options.reuseEnv,
  };
  return { project: { config, base, suiteConfiguration }, scope, output, environment, cucumber };
}

function projectRefusalOf(config: RunFileConfig, base: string, translate: Translate<MessageKey>): RunRefusal | undefined {
  // Told here, where the project is played: the server's pages only leave a project they cannot read ungrouped.
  try {
    declaredApplication(config);
  } catch (error) {
    return refusalOf(error);
  }
  // Before loading Cucumber: a glob matching nothing would silently serve an empty report, worse than an error. A suite
  // with its own configuration may keep its scenarios anywhere: the refusal of a run that plays nothing waits for it.
  if (suiteConfigurationFile(base) === undefined && !hasFeatureFiles(base)) {
    return {
      refusal: `${translate('nothing.in', { features: shownPath(path.resolve(base, 'features')) })}\n${translate('run.whereFeatures')}`,
    };
  }
  return undefined;
}

function runScopeOf(config: RunFileConfig, options: RunOptions, base: string, cwd: string): RunScope | RunRefusal {
  let targets: string[];
  let stack: ResolvedStack | undefined;
  try {
    targets = resolveRunTargets(options.targets, cwd, path.resolve(base));
    stack = resolveStack(config, options.stack);
    // Refused before the environment is raised: minutes of start-up for a run that cannot classify anything.
    selectScenarios(stack?.tags, options.tags, options.allScenarios);
  } catch (error) {
    return refusalOf(error);
  }
  const partial = isPartialRun(targets, options.tags);
  return {
    targets,
    stack,
    partial,
    narrowed: partial || stackNarrowsTheSuite(config, options.stack, options.allScenarios),
  };
}

/** The run's variables reach `up`/`down` through process.env; read against the environment as exported. */
function exportRunVariables(
  project: { readonly config: RunFileConfig; readonly base: string; readonly stack: ResolvedStack | undefined; readonly mounts: MountVariables },
  { console, translate, host }: RunContext,
): ProcessVariables {
  const { config, base, stack, mounts } = project;
  const variables = runProcessVariables({
    exported: host.exportedAtStart,
    declared: { ...declaredVariables(config), ...mounts.values },
    ...(stack !== undefined ? { stack } : {}),
    composeNamesItself: composeNamesItself(host.cwd, config.env?.up ?? ''),
    composeProjectName: composeProjectName(projectName(base)),
  });
  applyProcessVariables(host.environment, variables);
  writeRunVariables(host.environment, { stack: stack?.label });
  if (variables.overridden.length > 0) console.out(translate('run.exportedWins', { names: variables.overridden.join(', ') }));
  if (stack !== undefined) console.out(translate('run.stack', { stack: stack.label }));
  return variables;
}

function prepareReportsFolder(reports: string, sequenceTrace: string | undefined): void {
  fs.mkdirSync(path.resolve(reports), { recursive: true });
  // The sequence NDJSON is appended to: purged before the run, or past runs' spans would accumulate.
  if (sequenceTrace !== undefined) fs.rmSync(path.resolve(sequenceTrace), { force: true });
}
