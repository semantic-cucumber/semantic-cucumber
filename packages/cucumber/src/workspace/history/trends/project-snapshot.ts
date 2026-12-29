import type { ReportModel } from '../../../model/judgements/project/model';
import { lastRunTallyOf } from '../../../model/judgements/project/run/stack-matrix';

/** What took a snapshot: run measures only compare between snapshots of one machine, or of one job. */
export interface Measurer {
  readonly kind: 'local' | 'ci';
  /** The machine of a local run, the job of a CI one. */
  readonly id: string;
}

/** The commit a snapshot measures, as git told it; all null outside a repository. */
export interface SnapshotRevision {
  readonly commit: string | null;
  readonly branch: string | null;
  /** The commit's first line, which says on the history's curve what each point brought. */
  readonly subject?: string;
  /** Whether the working tree had uncommitted changes: the commit alone does not reproduce such a snapshot. */
  readonly dirty: boolean;
}

export interface Ratio {
  readonly covered: number;
  readonly total: number;
}

/** The measures of the home gauges, each absent where the project has nothing to count. */
export interface SnapshotMeasures {
  readonly scenarios: number;
  readonly cases?: Ratio;
  readonly routes?: Ratio;
  /** The share of the scenarios' steps that speak semantic phrases, the Quality gauge. */
  readonly semanticPercent: number;
  /** The scenarios the report reads whole, out of all: absent from a snapshot taken before it was kept. */
  readonly semantic?: Ratio;
}

export interface DomainMeasures {
  readonly domain: string;
  readonly scenarios: number;
  readonly cases?: Ratio;
  readonly semanticPercent?: number;
}

/** What tells why a curve moved: the cases each use case is expected to cover, and those it does. */
export interface UseCaseCases {
  readonly name: string;
  readonly domain: string;
  readonly expected: readonly string[];
  readonly covered: readonly string[];
}

/** Scenarios, each once whatever its ways and stacks; a point written before counts executions. */
export interface SnapshotRun {
  readonly passed: number;
  readonly failed: number;
  readonly total: number;
  readonly durationMs: number;
}

/** What a snapshot measures of the suite. */
export interface PlayedSuite {
  readonly stack: string;
  /** The tags the stack plays, when it plays part of the suite: its points measure that part. */
  readonly tags?: string;
}

/** What each line of a history says it was written in. */
export const SNAPSHOT_FORMAT = 2;

/** One line of a project's history. */
export interface ProjectSnapshot {
  readonly format: typeof SNAPSHOT_FORMAT;
  readonly at: string;
  readonly revision: SnapshotRevision;
  readonly played: PlayedSuite;
  readonly measuredBy: Measurer;
  /** `analysis` when the past was filled in by replaying the analysis on a commit: no run measures then. */
  readonly origin: 'run' | 'analysis';
  /** The version of the library whose rules judged the run: absent from a snapshot taken before it was kept. */
  readonly libraryVersion?: string;
  readonly measures: SnapshotMeasures;
  readonly domains: readonly DomainMeasures[];
  readonly useCases: readonly UseCaseCases[];
  readonly coveredRoutes?: readonly string[];
  readonly attachedRoutes?: readonly string[];
  readonly run?: SnapshotRun;
}

/** Where and when a snapshot is taken. */
export interface SnapshotMoment {
  readonly at: Date;
  readonly revision: SnapshotRevision;
  readonly played: PlayedSuite;
  readonly measuredBy: Measurer;
  readonly libraryVersion: string;
}

export type SnapshotModel = Pick<ReportModel, 'corpus' | 'synthesis' | 'http' | 'quality' | 'actions' | 'execution'> & Partial<Pick<ReportModel, 'incompleteness'>> & { readonly pages?: readonly { readonly kind: string }[] };

/** The snapshot of a frozen model: what its gauges say, by domain, and the cases of each use case. */
export function snapshotOf(model: SnapshotModel, moment: SnapshotMoment): ProjectSnapshot {
  const summary = model.execution?.summary;
  return {
    format: SNAPSHOT_FORMAT,
    at: moment.at.toISOString(),
    revision: moment.revision,
    played: moment.played,
    measuredBy: moment.measuredBy,
    origin: summary ? 'run' : 'analysis',
    libraryVersion: moment.libraryVersion,
    measures: measuresOf(model),
    domains: domainsOf(model),
    useCases: model.actions.flatMap(useCaseCasesOf),
    ...(model.http?.coveredRoutes === undefined ? {} : { coveredRoutes: model.http.coveredRoutes.map(routeName) }),
    ...(model.http?.attachedRoutes === undefined ? {} : { attachedRoutes: model.http.attachedRoutes.map(routeName) }),
    ...(summary ? { run: { ...scenarioRunOf(summary, model.execution?.matrix), durationMs: Math.round(summary.durationMs) } } : {}),
  };
}

function routeName(route: { readonly method: string; readonly path: string }): string {
  return `${route.method.toUpperCase()} ${route.path}`;
}

function scenarioRunOf(summary: NonNullable<SnapshotModel['execution']>['summary'], matrix: NonNullable<SnapshotModel['execution']>['matrix']): Omit<SnapshotRun, 'durationMs'> {
  const { passed, failed, total } = lastRunTallyOf(summary, matrix);
  return { passed, failed, total };
}

function measuresOf(model: SnapshotModel): SnapshotMeasures {
  const score = model.synthesis.score;
  const http = model.http;
  return {
    scenarios: model.corpus.scenarios,
    ...(score.totalCases > 0 ? { cases: { covered: score.coveredCases, total: score.totalCases } } : {}),
    ...(http && http.total > 0 ? { routes: { covered: http.covered, total: http.total } } : {}),
    semanticPercent: model.quality.percent,
    ...(model.incompleteness && model.incompleteness.total > 0 ? { semantic: { covered: model.incompleteness.semantic, total: model.incompleteness.total } } : {}),
  };
}

function domainsOf(model: SnapshotModel): DomainMeasures[] {
  const cases = new Map(model.synthesis.domains.map((domain) => [domain.domain, domain]));
  const quality = new Map(model.quality.byDomain.map((domain) => [domain.domain, domain]));
  const names = [...new Set([...quality.keys(), ...cases.keys()])].sort();
  return names.map((domain) => {
    const covered = cases.get(domain);
    const semantic = quality.get(domain);
    return {
      domain,
      scenarios: semantic?.scenarios ?? 0,
      ...(covered && covered.totalCases > 0 ? { cases: { covered: covered.coveredCases, total: covered.totalCases } } : {}),
      ...(semantic ? { semanticPercent: semantic.percent } : {}),
    };
  });
}

// A use case several endpoints serve keeps one entry per trigger: what moved says which endpoint.
function useCaseCasesOf(action: SnapshotModel['actions'][number]): UseCaseCases[] {
  const triggers = action.cases.length === 0 ? [undefined] : [...new Set(action.cases.map((entry) => entry.trigger))];
  return triggers.map((trigger) => {
    // The cases the score counts: expected and possible for this action.
    const counted = action.cases.filter((entry) => entry.trigger === trigger && entry.expected && entry.applies);
    return {
      name: trigger === undefined ? action.name : `${action.name} · ${trigger}`,
      domain: action.domain,
      expected: counted.map((entry) => entry.kind),
      covered: counted.filter((entry) => entry.covered).map((entry) => entry.kind),
    };
  });
}
