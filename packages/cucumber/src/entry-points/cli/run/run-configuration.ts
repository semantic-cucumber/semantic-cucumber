import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { directoryEntries } from '../../../support/directory-entries';
import { MISSING_TYPESCRIPT_LOADER, resolveImportFromProject, nodeStripsTypes, suiteConfigurationFile, typeScriptLoaderActive, typeScriptPreparation } from './run-loader';
import { check, type CheckResult } from '../../../model/check';
import { findStepFiles } from '../../../analysis/sources/feature-corpus';
import { readDeclarations } from '../../../analysis/declarations/step-declarations';
import type { MessageKey, Translate } from '../../../i18n';
import type { RunFilter } from '../../../configuration/project/run-stacks';
import { filterScenariosByTags, type HistoryStack, type SuitePlayed } from '../../../configuration/project/run-filter';
import { migrationProgress, stackMoveFails } from '../../../model/judgements/project/migration/migration';
import { ReportsLayout } from '../../../configuration/project/reports-layout';
import { loadRunConfig } from '../../../configuration/project/run-config';
import { checkPointerOf } from '../../../report/generation/check-pointer';
import { planWayVariants, scenariosInPlan, scenariosOf, WAY_PLANS, writeWayVariants, type WayDefinition, type WayPlan } from '../../../configuration/project/way-variants';
import { readRunFile, readTestRunHookFailed } from '../../../model/facts/run/run-file';
import { modelFileName, readReportModelFile } from '../../../model/facts/run/frozen-model';
import { buildReportModel } from '../../../model/judgements/project/model';
import { stackMoveSection } from './stacks/stack-move';
import { shownPath } from '../../../configuration/project/shown-path';
import { projectName } from '../../../workspace/registry/project-name';
import { projectApplication } from '../../../workspace/registry/applications/project-application';
import { SEMANTICS_GLOB } from '../../../configuration/project/semantics-glob';
import { phraseOf } from '../../../runtime/steps/phrase-step';
import type { Console } from '../console';
import { runEndSections, type ModelShown } from './run-end-sections';
import { interruptionOf } from '../../../model/judgements/project/run/played-scenarios';
import { runKey } from '../../../model/facts/run/execution';
import { httpRoutesInput, routesNotice } from '../options';
import type { RunOptions } from './run-options';

/** In the shape of a Cucumber config file. */
interface IntegrationConfig {
  readonly paths?: string[];
  readonly requireModule?: string[];
  readonly require?: string[];
  readonly import?: string[];
  readonly format: (string | [string, string])[];
  readonly formatOptions: Record<string, unknown>;
}

/** What a run knows of the project before handing it to Cucumber. */
export interface RunFacts {
  readonly base: string;
  readonly reports: ReportsLayout;
  readonly hasDrivers: boolean;
  /** A run the report's page started: the formatter streams each scenario to the page's console. */
  readonly liveScenarios?: boolean;
  readonly sequenceTrace?: string;
  /** The project has its own Cucumber configuration: it says what to load, the run only adds its formatter. */
  readonly ownConfiguration?: boolean;
  /** Without a project configuration, how steps load: ts-node's require hook, or as ES modules. */
  readonly loading?: 'require' | 'import';
  /** Whoever launched the run narrowed it to part of the suite: the formatter does not register it as the project's run. */
  readonly partial?: boolean;
  /** What the run plays of the suite, which `run` knows by its arguments and its stack: the formatter writes it on each scenario. */
  readonly suitePlayed?: SuitePlayed;
  /** What `run` alone knows of its end, handed to the formatter that ends every run. */
  readonly end?: RunEndFacts;
}

export interface RunEndFacts {
  /** A partial run writing where the suite's model lives: that model is kept, no other is written. */
  readonly keepsSuiteModel: boolean;
  /** The run writes where the suite's model lives: an interrupted run keeps that model too. */
  readonly suiteModelHere?: boolean;
  /** The stack the run's point joins; none for a partial run. */
  readonly history: HistoryStack | undefined;
  readonly played: PlayedSources;
  readonly routes?: string;
  readonly routesExclude?: string;
}

/**
 * What a run gives Cucumber. A project with its own configuration keeps it — its paths, its loader,
 * its formatters — and the run adds only the execution report. Without one, the run derives it from
 * the tree convention: the `.feature` files, then `drivers.ts` (it plugs the drivers before any
 * system), `semantics/`, `steps/`. The report is written to `reports/semantic-report.html` and served; the
 * trace is kept for `report --from-run`. Pure: the caller settles what is on disk.
 */
function endOptionsOf(end: RunEndFacts): Record<string, unknown> {
  return {
    ...(end.keepsSuiteModel ? { model: false } : {}),
    ...(end.suiteModelHere ? { suiteModelHere: true } : {}),
    history: end.history === undefined ? false : { stack: end.history.label, ...(end.history.tags !== undefined ? { tags: end.history.tags } : {}) },
    ...end.played,
    ...(end.routes !== undefined ? { routes: end.routes } : {}),
    ...(end.routesExclude !== undefined ? { routesExclude: end.routesExclude } : {}),
  };
}

export function integrationConfig(facts: RunFacts): IntegrationConfig {
  const { base, reports } = facts;
  const at = (relative: string): string => path.join(base, relative);
  const report: IntegrationConfig = {
    // The project's own configuration may already write to stdout: two stdout formatters is an error.
    format: [
      // Cucumber's summary without the library's hooks and frames in a failure.
      ...(facts.ownConfiguration ? [] : ['@semantic-cucumber/cucumber/run-summary']),
      ['@semantic-cucumber/cucumber/execution-report', reports.stream],
    ],
    formatOptions: {
      root: base,
      run: reports.runFile,
      ...(facts.end !== undefined ? endOptionsOf(facts.end) : {}),
      // Always written, never served by the formatter: `run` hands the report to the one server.
      out: reports.page,
      serve: false,
      announce: false,
      ...(facts.liveScenarios === true ? { liveScenarios: true } : {}),
      ...(facts.sequenceTrace ? { trace: facts.sequenceTrace } : {}),
      ...(facts.partial === true ? { partial: true } : {}),
      ...(facts.suitePlayed !== undefined ? { suitePlayed: facts.suitePlayed } : {}),
    },
  };
  if (facts.ownConfiguration) return report;
  const steps = [...(facts.hasDrivers ? [at('semantics/drivers.ts')] : []), at(SEMANTICS_GLOB), at('steps/**/*.ts')];
  return {
    paths: [at('features/**/*.feature')],
    ...(facts.loading === 'import' ? { import: steps } : { requireModule: ['ts-node/register'], require: steps }),
    ...report,
  };
}

export function hasFeatureFiles(base: string): boolean {
  const directory = path.join(base, 'features');
  if (!fs.existsSync(directory)) return false;
  const walk = (dir: string): boolean =>
    directoryEntries(dir).some((entry) => (entry.kind === 'directory' ? walk(entry.path) : entry.name.endsWith('.feature')));
  return walk(directory);
}

/**
 * What a run says once its formatter ended it (`endRun`: the model, the history point): the summary, then where the
 * model is. Nothing without a trace: the model does not lie about a run that did not happen.
 */
/** What a run ended with, as its summary reads it: the suite it analysed once, and where it wrote. */
export interface RunEndSummary {
  readonly base: string;
  readonly reports: ReportsLayout;
  readonly analysis: CheckResult;
  readonly keepsSuiteModel: boolean;
  /** The run writes where the suite's model lives: an interrupted run keeps that model, as a partial one does. */
  readonly suiteModelHere?: boolean;
}

/** The folders an analysis reads; none for the whole root. */
export interface PlayedSources {
  readonly features?: string;
  readonly steps?: string;
}

/**
 * What a run plays, for its analysis to read nothing else: features/ without a Cucumber configuration of the suite's, its
 * steps anywhere under the root. A configuration names its own paths, which the analysis does not read: the whole root.
 */
export function playedSourcesOf(base: string): PlayedSources {
  return suiteConfigurationFile(base) === undefined ? { features: 'features', steps: '.' } : {};
}

/** The suite as `run` analyses it: once per run, read by its model, its page and its summary. */
export function suiteAnalysis(base: string): CheckResult {
  return check({ root: base, ...playedSourcesOf(base) });
}

export function announceRunEnd(end: RunEndSummary, options: RunOptions, console: Console, translate: Translate<MessageKey>): void {
  const { base, reports, analysis } = end;
  const runFile = path.resolve(reports.runFile);
  if (!fs.existsSync(runFile)) return;

  if (analysis.featureFiles === 0) {
    console.err(translate('run.analysisSawNoFeature', { root: shownPath(base) }));
    return;
  }
  const runs = readRunFile(runFile);
  const interrupted = interruptionOf({ scenarios: analysis.models, execution: { byScenario: Object.fromEntries(runs.map((run) => [runKey(run), run])) } });
  const keepsSuiteModel = end.keepsSuiteModel || (end.suiteModelHere === true && interrupted !== undefined);
  const http = httpRoutesInput(options.sources, options.routes, routesNotice(console, translate), analysis);
  const modelFile = path.resolve(reports.folder, modelFileName(projectName(base)));
  // The model of the whole suite is what the report and the reference check read: part of it must not replace it.
  const model = keepsSuiteModel || !fs.existsSync(modelFile)
    ? buildReportModel(analysis, { http, runs, project: projectName(base) })
    : readReportModelFile(modelFile);
  const pointer = checkPointerOf(runFile, ReportsLayout.ofSuite(process.cwd(), loadRunConfig(process.cwd()).reports).runFile, process.cwd());
  const application = projectApplication(process.cwd());
  const modelShown: ModelShown = end.keepsSuiteModel ? 'keptOfAPart' : !keepsSuiteModel ? 'written' : fs.existsSync(modelFile) ? 'keptAsItWas' : 'none';
  const reading = { model, runs, analysis, pointer, modelPath: shownPath(modelFile), modelShown, pagePath: shownPath(path.resolve(reports.page)), tracePath: shownPath(runFile), ...(interrupted === undefined ? {} : { interrupted }), ...(application === undefined ? {} : { application }) };
  for (const section of runEndSections(reading, translate)) console.out(section);
}

type CucumberApi = typeof import('@cucumber/cucumber/api');

export type RunConfiguration = Awaited<ReturnType<CucumberApi['loadConfiguration']>>['runConfiguration'];

export function migrationOutcome(runFile: string, console: Console, translate: Translate<MessageKey>): number {
  const progress = migrationProgress(readRunFile(runFile));
  if (progress !== undefined) console.out(`\n${stackMoveSection(progress, translate).join('\n')}`);
  return stackMoveFails(progress, readTestRunHookFailed(runFile)) ? 1 : 0;
}

/** The run narrowed to the scenarios its stacks and `--tags` play, the filter left for the report to name. */
export async function withScenarioFilter(
  cucumber: CucumberApi,
  runConfiguration: RunConfiguration,
  filter: string | undefined,
  console: Console,
  translate: Translate<MessageKey>,
): Promise<{ readonly runConfiguration: RunConfiguration; readonly filter?: RunFilter }> {
  const filtered = await filterScenariosByTags(cucumber.loadSources, runConfiguration.sources, filter);
  if (filter === undefined || filtered === undefined) return { runConfiguration };
  console.out(translate('run.filter', { tags: filter, count: filtered.played, declared: filtered.declared }));
  return { runConfiguration: { ...runConfiguration, sources: filtered.sources }, filter: { tags: filter, declared: filtered.declared } };
}

/**
 * The run's configuration extended with one variant per alternative way of doing, written
 * outside the project so that the analysis never reads them as scenarios of its own. The support
 * code is loaded once, here, and handed to the run: Cucumber's own matching decides which
 * scenarios use a step with ways.
 */
export async function withWayVariants(
  cucumber: CucumberApi,
  runConfiguration: RunConfiguration,
  base: string,
  plan: WayPlan,
  console: Console,
  translate: Translate<MessageKey>,
): Promise<{ configuration: Parameters<CucumberApi['runCucumber']>[0]; directory?: string }> {
  if (!WAY_PLANS.includes(plan)) {
    throw new Error(`semantic-cucumber.json: "ways" is "${String(plan)}"; expected ${WAY_PLANS.map((known) => `"${known}"`).join(' or ')}.`);
  }
  const declared = new Map(
    findStepFiles(base)
      .flatMap((file) => readDeclarations(file, base))
      .filter((declaration) => declaration.ways !== undefined && typeof declaration.pattern === 'string')
      .map((declaration) => [declaration.pattern as string, declaration.ways ?? []]),
  );
  if (declared.size === 0) return { configuration: runConfiguration };

  const support = await cucumber.loadSupport(runConfiguration);
  // The public type hides the definitions the library holds; matching through them is the point.
  const { stepDefinitions } = support as unknown as {
    readonly stepDefinitions: readonly { readonly pattern: string | RegExp; matchesStepName(text: string): boolean }[];
  };
  const definitions: WayDefinition[] = stepDefinitions.flatMap((definition) => {
    const phrase = phraseOf(definition.pattern);
    const ways = phrase === undefined ? undefined : declared.get(phrase);
    return ways === undefined ? [] : [{ ways, matches: (text: string) => definition.matchesStepName(text) }];
  });
  const { plan: planned } = await cucumber.loadSources(runConfiguration.sources);
  const uris = [...new Set(planned.map((pickle) => pickle.uri))];
  const readSource = (uri: string): string => fs.readFileSync(path.resolve(process.cwd(), uri), 'utf8');
  const scenarios = scenariosInPlan(
    uris.flatMap((uri) => scenariosOf(uri, readSource(uri))),
    planned.map((pickle) => ({ uri: pickle.uri, line: pickle.location.line })),
  );
  const variants = planWayVariants(scenarios, definitions, plan);
  if (variants.length === 0) return { configuration: { ...runConfiguration, support } };

  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-ways-'));
  const located = writeWayVariants(variants, readSource, directory);
  console.out(translate('run.ways', { plan, scenarios: planned.length, runs: planned.length + variants.length, count: variants.length }));
  return {
    configuration: {
      ...runConfiguration,
      support,
      sources: { ...runConfiguration.sources, paths: [...runConfiguration.sources.paths, ...located] },
    },
    directory,
  };
}

/** Hooks TypeScript into this process when the steps need it and nothing does it yet (see `typeScriptPreparation`). */
export async function prepareTypeScript(importPaths: readonly string[]): Promise<void> {
  const tsx = resolveImportFromProject(process.cwd(), 'tsx/esm/api');
  const preparation = typeScriptPreparation({
    importPaths,
    loaderActive: typeScriptLoaderActive(process.env['NODE_OPTIONS'], process.execArgv),
    tsxAvailable: tsx !== undefined,
    nodeStripsTypes: nodeStripsTypes(process.features as { typescript?: unknown }),
  });
  if (preparation === 'missing-loader') throw new Error(MISSING_TYPESCRIPT_LOADER);
  if (preparation !== 'register-tsx') return;
  // Both hooks, as `--import tsx` does: a `.ts` file outside a `"type": "module"` package is CommonJS.
  for (const api of ['tsx/esm/api', 'tsx/cjs/api']) {
    const resolved = resolveImportFromProject(process.cwd(), api);
    if (resolved === undefined) continue;
    const { register } = (await import(pathToFileURL(resolved).href)) as { register: () => unknown };
    register();
  }
}
