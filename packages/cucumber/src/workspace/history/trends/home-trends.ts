import type { HistoryDirectory } from '../history-directory';
import type { ProjectSnapshot, Ratio } from './project-snapshot';
import { percentOf, pointsBetween } from '../../../model/judgements/project/coverage/percent';

export type GaugeKey = 'cases' | 'routes' | 'quality' | 'semantic';

/** A service entering a curve that sums several: from then on, the curve counts more than before. */
export interface CurveJoin {
  readonly at: string;
  readonly service: string;
}

/** Where services joined a gauge's curve, by the index of the value they joined at. */
export interface GaugeJoin {
  readonly index: number;
  readonly services: readonly string[];
}

/**
 * A gauge's recent curve: its values, oldest first, and how far it moved over them (an application's leaves the
 * arrivals of its services out). `from` is set when the history starts after the window does: the curve then covers
 * less than its label.
 */
export interface GaugeTrend {
  readonly values: readonly number[];
  readonly change: number;
  readonly joins?: readonly GaugeJoin[];
  readonly from?: string;
}

/** What the home adds to its gauges; nothing where the history has fewer than two points. */
export interface HomeTrends {
  readonly gauges: Partial<Record<GaugeKey, GaugeTrend>>;
  /** How many scenarios more, or fewer, than a week ago. */
  readonly scenarios?: number;
  /** Set when the history starts after a week ago. */
  readonly scenariosFrom?: string;
  /** The services that joined the curves within the window. */
  readonly joins?: readonly CurveJoin[];
}

const DAY = 24 * 60 * 60 * 1000;
export const GAUGE_WINDOW_DAYS = 14;
export const SCENARIO_WINDOW_DAYS = 7;

/** The track a branch is compared with, and continued back by. */
export const MAIN_TRACK = 'main';

/**
 * The curve of a track on one stack: its own snapshots, continued back by those of `main` before it left it, so that
 * a young branch already draws where it comes from. `forkAt` is when it left `main` (git's merge base); unknown — a
 * track that is no branch here —, its first snapshot stands for it. Two stacks of one suite measure different
 * populations: one curve through both drew falls that never happened.
 */
export function trackLine(history: HistoryDirectory, projectId: string, track: string, stack: string, forkAt?: string): ProjectSnapshot[] {
  const onStack = (snapshot: ProjectSnapshot): boolean => snapshot.played.stack === stack;
  const own = history.track(projectId, track).filter(onStack);
  if (track === MAIN_TRACK) return own;
  // A branch that took main in since it ran left it later than its first points: those stay its own.
  const firstOwn = own[0]?.at;
  const from = forkAt === undefined || (firstOwn !== undefined && firstOwn < forkAt) ? firstOwn : forkAt;
  const before = history.track(projectId, MAIN_TRACK).filter((snapshot) => onStack(snapshot) && (from === undefined || snapshot.at < from));
  return [...before, ...own];
}

/** What a curve reads of a snapshot: when, and what it measured; an application's sums are no snapshot of their own. */
export type MeasuredPoint = Pick<ProjectSnapshot, 'at' | 'measures'>;

export function homeTrendsOf(line: readonly MeasuredPoint[], now: Date, joins: readonly CurveJoin[] = []): HomeTrends | undefined {
  if (line.length < 2) return undefined;
  const windowStart = now.getTime() - GAUGE_WINDOW_DAYS * DAY;
  const recent = since(line, windowStart);
  const gauges: Partial<Record<GaugeKey, GaugeTrend>> = {};
  const trend = (value: (point: MeasuredPoint) => number | undefined): GaugeTrend | undefined => trendOf(recent, value, joins, windowStart);
  const cases = trend((point) => ratioPercentOf(point.measures.cases));
  const routes = trend((point) => ratioPercentOf(point.measures.routes));
  const quality = trend((point) => point.measures.semanticPercent);
  const semantic = trend((point) => ratioPercentOf(point.measures.semantic));
  if (cases) gauges.cases = cases;
  if (routes) gauges.routes = routes;
  if (quality) gauges.quality = quality;
  if (semantic) gauges.semantic = semantic;
  const weekStart = now.getTime() - SCENARIO_WINDOW_DAYS * DAY;
  const weekAgo = since(line, weekStart);
  const scenarios = weekAgo.length < 2 ? undefined : weekAgo.at(-1)!.measures.scenarios - weekAgo[0]!.measures.scenarios;
  const scenariosFrom = scenarios === undefined ? undefined : startAfter(weekAgo, weekStart);
  const recentJoins = joins.filter((join) => recent.length > 1 && join.at > recent[0]!.at);
  return {
    gauges,
    ...(scenarios !== undefined ? { scenarios } : {}),
    ...(scenariosFrom !== undefined ? { scenariosFrom } : {}),
    ...(recentJoins.length > 0 ? { joins: recentJoins } : {}),
  };
}

/** The snapshots from `start` on, preceded by the last one before it: the value the window starts from. */
function since(line: readonly MeasuredPoint[], start: number): MeasuredPoint[] {
  const inside = line.findIndex((snapshot) => Date.parse(snapshot.at) >= start);
  if (inside === -1) return line.slice(-1);
  return line.slice(Math.max(0, inside - 1));
}

function trendOf(points: readonly MeasuredPoint[], value: (point: MeasuredPoint) => number | undefined, joins: readonly CurveJoin[], windowStart: number): GaugeTrend | undefined {
  const known = points.flatMap((point) => {
    const measured = value(point);
    return measured === undefined ? [] : [{ point, value: measured }];
  });
  if (known.length < 2) return undefined;
  const values = known.map((entry) => entry.value);
  const knownPoints = known.map((entry) => entry.point);
  const joined = joinsAlong(knownPoints, joins);
  const from = startAfter(knownPoints, windowStart);
  return { values, change: pointsBetween(values[0]!, values.at(-1)!), ...(joined.length > 0 ? { joins: joined } : {}), ...(from !== undefined ? { from } : {}) };
}

function joinsAlong(points: readonly MeasuredPoint[], joins: readonly CurveJoin[]): GaugeJoin[] {
  return points.flatMap((point, index) => {
    const services = index === 0 ? [] : joinedBetween(points[index - 1]!, point, joins);
    return services.length === 0 ? [] : [{ index, services }];
  });
}

function joinedBetween(before: MeasuredPoint, after: MeasuredPoint, joins: readonly CurveJoin[]): string[] {
  return joins.filter((join) => join.at > before.at && join.at <= after.at).map((join) => join.service);
}

function startAfter(points: readonly MeasuredPoint[], windowStart: number): string | undefined {
  const first = points[0]!.at;
  return Date.parse(first) > windowStart ? first : undefined;
}

function ratioPercentOf(ratio: Ratio | undefined): number | undefined {
  return ratio === undefined || ratio.total === 0 ? undefined : percentOf(ratio.covered, ratio.total);
}
