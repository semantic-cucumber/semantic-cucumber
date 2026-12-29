import { modelFileName } from '../../../configuration/project/reports-layout';
import { OtherFormat } from '../../../support/failures/other-format';
import { versionedReading } from '../../../support/files/versioned-reading';
import fs from 'node:fs';
import path from 'node:path';
import { frozenReportOf, type SourcesRevision } from '../../facts/run/frozen-model';
import { type ExecutionSummary, type ScenarioStatus } from '../../facts/run/execution';
import { failingByStatusOf, scenariosFailingTheRun, summaryPlayedStrictly, type FailingStatus } from './run/run-failure';
import { lastRunTallyOf, runEndOf, type StacksVerdict } from './run/stack-matrix';
import { frontSynthesis, isFrontCorpus, rightsTested } from './front-facet';
import { percentOf } from './coverage/percent';
import { measuresOfTheSuiteLeftOut } from './run/coverage-shown';
import { scenariosWithOneActOf } from './migration/scenarios-of-one-act';
import { executionsReadOf, failingScenariosOf, failingWaysToName, scenarioStatusOf, type ExecutionsRead } from './run/scenario-status';
import { withWays } from '../../../configuration/project/variant-names';
import { countsSum } from './coverage/action-coverage';

/** What a project's home tells of it without opening it: its last run and its gauges, as the run froze them. */
export interface ProjectGlance {
  readonly run?: {
    /** Scenarios, each once whatever its ways and stacks. */
    readonly passed: number;
    readonly failingTheRun: number;
    /** The same scenarios by what each is: those that failed, those not defined… */
    readonly failingByStatus: readonly FailingStatus[];
    readonly total: number;
    /** What was played: the scenarios again by another way, or on another stack. */
    readonly executions: number;
    readonly variants: number;
    readonly durationMs: number;
    /** When Cucumber ended, on the last stack when it played several. */
    readonly at: Date;
    readonly failing: readonly string[];
  };
  readonly gauges: readonly ProjectGauge[];
  /** The scenarios of the suite. */
  readonly scenarios?: number;
  /** The scenarios of one act, which the migration rates: what weighs a project's migration among an application's. */
  readonly scenariosWithOneAct?: number;
}

export interface ProjectGauge {
  /** A back's cases and routes; a front's actions touched, rights tested and the cases of its use cases. */
  readonly key: 'cases' | 'routes' | 'actions' | 'rights' | 'quality' | 'semantic';
  readonly percent: number;
  readonly covered?: number;
  readonly total?: number;
}

/** The part of a frozen model the glance reads; a field may be missing from an older model, or null where it does not apply. */
export interface FrozenModelGlimpse {
  readonly synthesis?: { readonly score?: { readonly percent: number; readonly coveredCases: number; readonly totalCases: number } | null } | null;
  readonly http?: { readonly percent: number; readonly covered: number; readonly total: number } | null;
  /** The coverage of the use cases played, which the gauges show after a run of a part chosen by hand. */
  readonly playedPart?: Pick<FrozenModelGlimpse, 'synthesis' | 'http'>;
  readonly corpus?: { readonly scenarios?: number } | null;
  readonly quality?: { readonly percent: number; readonly scenarios?: number } | null;
  readonly incompleteness?: { readonly semantic: number; readonly total: number } | null;
  readonly execution?: {
    readonly summary?: (Pick<ExecutionSummary, 'passed' | 'failed' | 'total' | 'durationMs' | 'endedAt' | 'scenarios' | 'notStrict'> & { readonly variants?: number }) | null;
    readonly byScenario?: Readonly<Record<string, { readonly status?: ScenarioStatus }>> | null;
    readonly variants?: ExecutionsRead['variants'];
    readonly matrix?: { readonly verdict?: StacksVerdict } | null;
  } | null;
  readonly pages?: Parameters<typeof frontSynthesis>[0] | null;
  readonly scenarios?: Parameters<typeof frontSynthesis>[1] | null;
  readonly scenariosWithOneAct?: Parameters<typeof frontSynthesis>[1];
  readonly actionCoverage?: { readonly pages: readonly { readonly touched: number; readonly total: number }[] } | null;
}

/** The glance of a frozen model; the gauges in the Summary's order, those the model lacks or that count nothing left out. */
export function glanceOf(model: FrozenModelGlimpse, runAt: Date | undefined): ProjectGlance {
  const gauges: ProjectGauge[] = isFrontCorpus(model.pages ?? []) ? frontGauges(model) : backGauges(model);
  if (model.quality) gauges.push({ key: 'quality', percent: model.quality.percent });
  if (model.incompleteness && model.incompleteness.total > 0) gauges.push(ratioGauge('semantic', model.incompleteness.semantic, model.incompleteness.total));
  const counted = countedScenariosOf(model);
  const summary = model.execution?.summary;
  if (!summary || runAt === undefined) return { gauges, ...counted };
  const tally = lastRunTallyOf(summary, model.execution?.matrix);
  const strict = summaryPlayedStrictly(summary);
  return {
    gauges,
    ...counted,
    run: {
      passed: tally.passed,
      failingTheRun: scenariosFailingTheRun(tally, strict),
      failingByStatus: failingByStatusOf(tally, strict),
      total: tally.total,
      executions: summary.total,
      variants: summary.variants ?? 0,
      durationMs: summary.durationMs,
      at: runAt,
      failing: failingOf(model, strict),
    },
  };
}

function countedScenariosOf(model: FrozenModelGlimpse): Pick<ProjectGlance, 'scenarios' | 'scenariosWithOneAct'> {
  return {
    ...(model.corpus?.scenarios === undefined ? {} : { scenarios: model.corpus.scenarios }),
    ...(model.quality?.scenarios === undefined ? {} : { scenariosWithOneAct: model.quality.scenarios }),
  };
}

function backGauges(model: FrozenModelGlimpse): ProjectGauge[] {
  const gauges: ProjectGauge[] = [];
  const { synthesis, http } = model.playedPart ?? model;
  const score = synthesis?.score;
  if (score && score.totalCases > 0) gauges.push({ key: 'cases', percent: score.percent, covered: score.coveredCases, total: score.totalCases });
  if (http && http.total > 0) gauges.push({ key: 'routes', percent: http.percent, covered: http.covered, total: http.total });
  return gauges;
}

/** A front's measures, as its report reads them: the cases of its use cases are in the unit of a back's. */
function frontGauges(model: FrozenModelGlimpse): ProjectGauge[] {
  if (measuresOfTheSuiteLeftOut(model)) return casesGauge(model.playedPart ?? model);
  const gauges: ProjectGauge[] = [];
  const coverage = model.actionCoverage?.pages ?? [];
  const actions = countsSum(coverage);
  if (actions.total > 0) gauges.push(ratioGauge('actions', actions.touched, actions.total));
  const executions = executionsReadOf(model.execution);
  const rights = rightsTested(frontSynthesis(model.pages ?? [], scenariosWithOneActOf(model), (scenario) => scenarioStatusOf(scenario.key, executions), model.scenarios ?? []));
  if (rights.total > 0) gauges.push(ratioGauge('rights', rights.done, rights.total));
  const score = model.synthesis?.score;
  if (score && score.totalCases > 0) gauges.push({ key: 'cases', percent: score.percent, covered: score.coveredCases, total: score.totalCases });
  return gauges;
}

function casesGauge({ synthesis }: Pick<FrozenModelGlimpse, 'synthesis'>): ProjectGauge[] {
  const score = synthesis?.score;
  return score && score.totalCases > 0 ? [{ key: 'cases', percent: score.percent, covered: score.coveredCases, total: score.totalCases }] : [];
}

function ratioGauge(key: ProjectGauge['key'], covered: number, total: number): ProjectGauge {
  return { key, percent: percentOf(covered, total), covered, total };
}

/** A scenario's key is `file:line|name`: its name is what a person recognises, followed by the other ways failing the run. */
function failingOf(model: FrozenModelGlimpse, strict: boolean): string[] {
  return failingScenariosOf(executionsReadOf(model.execution), strict).map(({ key, failing }) => withWays(key.slice(key.indexOf('|') + 1), failingWaysToName(failing)));
}

/**
 * The glance of the project whose run file is `runFile`, read from the model its last run froze beside it; none
 * before a first run, or when the model cannot be read: the home then says nothing rather than something stale.
 */
export function readProjectGlance(runFile: string, project: string): ProjectGlance | undefined {
  return readGlance(frozenFilesBeside(runFile, project));
}

/** Where a run left what it froze. */
export interface FrozenFiles {
  readonly model: string;
  /** Its run file, in the project; a store keeps the model alone. */
  readonly run?: string;
  /** When the run was, when it is known without reading its model. */
  readonly at?: Date;
}

/** Where a project's last run left its run file and its model: side by side, in its reports. */
export type CloneFiles = FrozenFiles & { readonly run: string };

export function frozenFilesBeside(runFile: string, project: string): CloneFiles {
  return { run: runFile, model: path.join(path.dirname(runFile), modelFileName(project)) };
}

/** The glance of a run, wherever its files lie — in the project, or in a store. */
export function readGlance(files: FrozenFiles): ProjectGlance | undefined {
  const model = readFrozenModel(files);
  if (model === undefined) return undefined;
  return glanceOf(model as FrozenModelGlimpse, files.at ?? frozenRunDate(files));
}

/** When the run of a frozen model ended, as the model says it; none for a model that holds no run. */
export function frozenRunDate(files: FrozenFiles): Date | undefined {
  const endedAt = runEndOf((readFrozenModel(files) as FrozenModelGlimpse | undefined)?.execution);
  return endedAt === undefined ? undefined : new Date(endedAt);
}

/** A model file there is, and this version cannot read: another wrote it, or it is damaged. */
export interface UnreadModel {
  readonly newer: boolean;
}

interface FrozenReading {
  readonly model?: unknown;
  readonly revision?: SourcesRevision;
  readonly unread?: UnreadModel;
}

/** The revision of the sources the run of a model file read, read with its model. */
export function readFrozenRevision(files: FrozenFiles): SourcesRevision | undefined {
  return readingOf(files)?.revision;
}

/** The report's model of what a run froze; none before a first run, or when it cannot be read (`unreadModelOf`). */
export function readFrozenModel(files: FrozenFiles): unknown {
  return readingOf(files)?.model;
}

/** What a page says of the last run: its glance, or why it has none. */
export function lastRunIn(files: FrozenFiles | undefined): { readonly glance?: ProjectGlance; readonly unread?: UnreadModel } {
  if (files === undefined) return {};
  const unread = unreadModelOf(files);
  if (unread !== undefined) return { unread };
  const glance = readGlance(files);
  return glance === undefined ? {} : { glance };
}

/** Why the model a run froze is not read; none when it is, and before a first run. */
export function unreadModelOf(files: FrozenFiles): UnreadModel | undefined {
  return readingOf(files)?.unread;
}

// A model frozen as its facts is judged again at each reading, and a page reads every project's.
const frozenReadingIn = versionedReading(frozenIn);

function readingOf(files: FrozenFiles): FrozenReading | undefined {
  return frozenReadingIn(files.model);
}

function frozenIn(file: string): FrozenReading {
  try {
    return frozenReportOf(JSON.parse(fs.readFileSync(file, 'utf8')), file);
  } catch (error) {
    return { unread: { newer: error instanceof OtherFormat && error.format > error.known } };
  }
}

/** A run's duration as a person says it: seconds under a minute, minutes after. */
export function spokenDuration(milliseconds: number): string {
  const seconds = Math.round(milliseconds / 1000);
  if (seconds === 0) return '< 1 s';
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${String(rest).padStart(2, '0')}`;
}

