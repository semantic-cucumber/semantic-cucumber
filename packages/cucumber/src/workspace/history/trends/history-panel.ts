import type { GitRun } from '../git-run';
import type { ProjectSnapshot, Ratio, SnapshotMeasures } from './project-snapshot';
import { percentOf } from '../../../model/judgements/project/coverage/percent';

/** The measures of the panel's tabs, in their order. */
export const METRICS = ['scenarios', 'cases', 'routes', 'semantic', 'quality', 'green', 'duration'] as const;
export type MetricKey = (typeof METRICS)[number];

/** The periods the panel counts back over from its last point, in days; `all` from the first. */
export const PANEL_PERIODS = { month: 31, quarter: 92, all: null } as const;
export type PanelPeriod = keyof typeof PANEL_PERIODS;

/** The measures that are a share of a count. */
export type RatioKey = 'cases' | 'routes' | 'semantic';

/** The counts behind the percentages of some measures, as kept in a snapshot. */
export function ratiosOf(measures: { readonly cases?: Ratio; readonly routes?: Ratio; readonly semantic?: Ratio }): Partial<Record<RatioKey, Ratio>> | undefined {
  const ratios: Partial<Record<RatioKey, Ratio>> = {};
  if (measures.cases !== undefined && measures.cases.total > 0) ratios.cases = measures.cases;
  if (measures.routes !== undefined && measures.routes.total > 0) ratios.routes = measures.routes;
  if (measures.semantic !== undefined && measures.semantic.total > 0) ratios.semantic = measures.semantic;
  return Object.keys(ratios).length === 0 ? undefined : ratios;
}

/** The measures a domain has a value of. */
export type DomainMetricKey = 'scenarios' | 'cases' | 'quality';

/** One point of the panel's curve, its measures already worked out: the page only draws. */
export interface PanelPoint {
  readonly at: string;
  readonly commit: string | null;
  readonly subject?: string;
  readonly branch: string | null;
  readonly values: Partial<Record<MetricKey, number>>;
  /** The counts a percentage was worked out from: 35 % alone hides that 50 routes of 141 can follow 49 of 127. */
  readonly ratios?: Partial<Record<RatioKey, Ratio>>;
  readonly domains: Readonly<Record<string, Partial<Record<DomainMetricKey, number>>>>;
}

export interface Release {
  readonly name: string;
  readonly at: string;
}

/** A curve — a track on a stack —, as the panel draws it. */
export interface PanelTrack {
  readonly name: string;
  readonly points: readonly PanelPoint[];
  /** When it left `main`: compared with it, the two curves part there. */
  readonly forkAt?: string;
  /** The curve of main on the same stack, compared with by default. */
  readonly main?: string;
  /** The tags its stack plays: its points count part of the suite. */
  readonly filter?: string;
}

/** A service entering a curve that sums several, with what it brought: an application's curve grows by it. */
export interface PanelJoin {
  readonly at: string;
  readonly service: string;
  readonly measures: SnapshotMeasures;
}

export interface HistoryPanel {
  /** Every track with a curve to draw, the one the panel opens on first. */
  readonly tracks: readonly PanelTrack[];
  /** The measures some point has a value of: a front has no routes, an analysis-only past no run. */
  readonly metrics: readonly MetricKey[];
  readonly releases: readonly Release[];
  readonly joins?: readonly PanelJoin[];
  /**
   * How far each measure moved over each period, worked out by the server where the page's last-minus-first would be
   * wrong: an application's services arrive, and their arrival is no progress.
   */
  readonly changes?: Readonly<Record<PanelPeriod, Partial<Record<MetricKey, number>>>>;
}

export interface SnapshotTrack {
  readonly name: string;
  readonly snapshots: readonly ProjectSnapshot[];
  readonly forkAt?: string;
  readonly main?: string;
  readonly filter?: string;
}

/**
 * The panel of a project's tracks, `current` first; none when no track has two points. The run's measures (green,
 * duration) of a track come from one source only, its last snapshot's: two machines' durations do not draw one
 * curve.
 */
export function historyPanelOf(tracks: readonly SnapshotTrack[], current: string, releases: readonly Release[] = []): HistoryPanel | undefined {
  const drawn = tracks.filter((track) => track.snapshots.length >= 2).map(panelTrackOf);
  if (drawn.length === 0) return undefined;
  const ordered = [...drawn.filter((track) => track.name === current), ...drawn.filter((track) => track.name !== current)];
  const points = ordered.flatMap((track) => track.points);
  const metrics = METRICS.filter((metric) => points.some((point) => point.values[metric] !== undefined));
  const first = points.reduce((oldest, point) => (point.at < oldest ? point.at : oldest), points[0]!.at);
  return { tracks: ordered, metrics, releases: releases.filter((release) => release.at >= first) };
}

function panelTrackOf(track: SnapshotTrack): PanelTrack {
  const source = track.snapshots.at(-1)!.measuredBy;
  const sameSource = (snapshot: ProjectSnapshot): boolean => snapshot.measuredBy.kind === source.kind && snapshot.measuredBy.id === source.id;
  return {
    name: track.name,
    points: track.snapshots.map((snapshot) => pointOf(snapshot, sameSource(snapshot))),
    ...(track.forkAt !== undefined ? { forkAt: track.forkAt } : {}),
    ...(track.main !== undefined ? { main: track.main } : {}),
    ...(track.filter !== undefined ? { filter: track.filter } : {}),
  };
}

function pointOf(snapshot: ProjectSnapshot, runComparable: boolean): PanelPoint {
  const values: Partial<Record<MetricKey, number>> = { scenarios: snapshot.measures.scenarios, quality: snapshot.measures.semanticPercent };
  const cases = ratioPercentOf(snapshot.measures.cases);
  const routes = ratioPercentOf(snapshot.measures.routes);
  const semantic = ratioPercentOf(snapshot.measures.semantic);
  if (cases !== undefined) values.cases = cases;
  if (routes !== undefined) values.routes = routes;
  if (semantic !== undefined) values.semantic = semantic;
  const run = snapshot.run;
  if (runComparable && run !== undefined && run.total > 0) {
    values.green = percentOf(run.passed, run.total);
    values.duration = Math.round(run.durationMs / 100) / 10;
  }
  const domains: Record<string, Partial<Record<DomainMetricKey, number>>> = {};
  for (const domain of snapshot.domains) {
    const domainCases = ratioPercentOf(domain.cases);
    domains[domain.domain] = {
      scenarios: domain.scenarios,
      ...(domainCases !== undefined ? { cases: domainCases } : {}),
      ...(domain.semanticPercent !== undefined ? { quality: domain.semanticPercent } : {}),
    };
  }
  const ratios = ratiosOf(snapshot.measures);
  return {
    at: snapshot.at,
    commit: snapshot.revision.commit,
    ...(ratios !== undefined ? { ratios } : {}),
    ...(snapshot.revision.subject !== undefined ? { subject: snapshot.revision.subject } : {}),
    branch: snapshot.revision.branch,
    values,
    domains,
  };
}

function ratioPercentOf(ratio: Ratio | undefined): number | undefined {
  return ratio === undefined || ratio.total === 0 ? undefined : percentOf(ratio.covered, ratio.total);
}

/** The repository's tags and when each was made, oldest first: the releases drawn across the curve. */
export function releasesOf(run: GitRun): Release[] {
  const listed = run(['for-each-ref', '--sort=creatordate', '--format=%(refname:short)%09%(creatordate:iso-strict)', 'refs/tags']);
  if (listed === null) return [];
  return listed.split('\n').flatMap((line) => {
    const [name, date] = line.split('\t');
    const at = date === undefined ? Number.NaN : Date.parse(date);
    return name && !Number.isNaN(at) ? [{ name, at: new Date(at).toISOString() }] : [];
  });
}
