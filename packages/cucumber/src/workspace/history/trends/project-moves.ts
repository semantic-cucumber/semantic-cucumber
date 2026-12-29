import type { FailingStatus } from '../../../model/judgements/project/run/run-failure';
import type { ProjectGlance, UnreadModel } from '../../../model/judgements/project/project-glance';
import { GAUGE_WINDOW_DAYS, homeTrendsOf, type GaugeKey, type HomeTrends } from './home-trends';
import type { ProjectSnapshot } from './project-snapshot';

/** The gauges whose moves the server's home tells: the migration by its rating, as the application's gauges read it. */
export type MovingGauge = (typeof MOVING_GAUGES)[number];

/** What the server's home knows of a project: its last run, and its most recent track's history. */
export interface ProjectState<Project> {
  readonly project: Project;
  readonly glance?: ProjectGlance;
  /** Set when its last run is kept and cannot be read. */
  readonly unread?: UnreadModel;
  readonly line: readonly ProjectSnapshot[];
}

/** The one fact a project's tile tells, with what draws it. */
export type ProjectMove =
  | { readonly kind: 'rise' | 'fall'; readonly gauge: MovingGauge; readonly value: number; readonly change: number; readonly values: readonly number[]; readonly from?: string }
  | { readonly kind: 'grown'; readonly scenarios: number; readonly change: number; readonly values: readonly number[]; readonly from?: string }
  | { readonly kind: 'failing'; readonly passed: number; readonly total: number; readonly failingTheRun: number; readonly failingByStatus: readonly FailingStatus[]; readonly at: Date; readonly failing: readonly string[] }
  | { readonly kind: 'stale'; readonly at: Date; readonly passed: number; readonly total: number }
  | { readonly kind: 'recent'; readonly at: Date; readonly passed: number; readonly total: number; readonly durationMs: number };

export interface Placed<Project> {
  readonly project: Project;
  readonly move: ProjectMove;
}

export interface ServerMoves<Project> {
  readonly rising: readonly Placed<Project>[];
  readonly watch: readonly Placed<Project>[];
  /** The last runs, when no project moved: the page is never empty. */
  readonly recent: readonly Placed<Project>[];
  readonly withoutRun: number;
}

const TILES_PER_SECTION = 3;
const STALE_DAYS = 21;
const DAY = 24 * 60 * 60 * 1000;

/** A project that ran, its run at hand. */
type RanState<Project> = ProjectState<Project> & { glance: { run: NonNullable<ProjectGlance['run']> } };

/**
 * Where each project stands on the server's home: failures first, a fall, a run that dates, then what rose. A
 * project shows once, where it most asks to act; a run that dates only counts when others ran since — a project
 * worked on less often is not neglected for it.
 */
export function serverMovesOf<Project>(states: readonly ProjectState<Project>[], now: Date): ServerMoves<Project> {
  const ran = states.filter(hasRun);
  const latestRun = latestRunOf(ran);
  const placed = ran.flatMap((state) => {
    const move = projectMoveOf(state, latestRun, now);
    return move === undefined ? [] : [{ project: state.project, move }];
  });
  const watch = byConcern(placed.filter((entry) => WATCHED.includes(entry.move.kind))).slice(0, TILES_PER_SECTION);
  // A gauge's rise says more than scenarios added: those come first, each kind by the size of its change.
  const risingShown = placed
    .filter((entry) => entry.move.kind === 'rise' || entry.move.kind === 'grown')
    .sort((left, right) => Number(right.move.kind === 'rise') - Number(left.move.kind === 'rise') || changeOf(right.move) - changeOf(left.move))
    .slice(0, TILES_PER_SECTION);
  const shown = new Set([...watch, ...risingShown].map((entry) => entry.project));
  const recent =
    risingShown.length > 0
      ? []
      : ran
          .filter((state) => !shown.has(state.project))
          .sort((left, right) => right.glance.run.at.getTime() - left.glance.run.at.getTime())
          .slice(0, TILES_PER_SECTION)
          .map((state) => ({ project: state.project, move: recentOf(state) }));
  return { rising: risingShown, watch, recent, withoutRun: states.length - ran.length };
}

/**
 * Every project with its move, the most worrying first: failures, falls, runs that date, then the
 * others in their order, those without a run last — the order of an application's services.
 */
export function rankedByConcern<Project>(states: readonly ProjectState<Project>[], now: Date): { readonly project: Project; readonly move?: ProjectMove }[] {
  const ran = states.filter(hasRun);
  const latestRun = latestRunOf(ran);
  const moved = ran.map((state) => ({ project: state.project, move: projectMoveOf(state, latestRun, now) ?? recentOf(state) }));
  const watched = byConcern(moved.filter((entry) => WATCHED.includes(entry.move.kind)));
  const rest = moved.filter((entry) => !WATCHED.includes(entry.move.kind));
  return [...watched, ...rest, ...states.filter((state) => !hasRun(state)).map((state) => ({ project: state.project }))];
}

const WATCHED: readonly ProjectMove['kind'][] = ['failing', 'fall', 'stale'];

/** The one fact a project's run and history tell, the most pressing first; none when nothing moved. */
function projectMoveOf<Project>(state: RanState<Project>, latestRun: number, now: Date): ProjectMove | undefined {
  const run = state.glance.run;
  const moves = gaugeMoves(homeTrendsOf(state.line, now)?.gauges ?? {}).filter((move) => !onlyMoreExpected(move, state.line, now));
  const fall = moves.filter((move) => move.change < 0).sort((left, right) => left.change - right.change)[0];
  const rise = moves.filter((move) => move.change > 0).sort((left, right) => right.change - left.change)[0];
  const old = now.getTime() - run.at.getTime() > STALE_DAYS * DAY && latestRun - run.at.getTime() > STALE_DAYS * DAY;
  if (run.failingTheRun > 0) return { kind: 'failing', passed: run.passed, total: run.total, failingTheRun: run.failingTheRun, failingByStatus: run.failingByStatus, at: run.at, failing: run.failing };
  if (fall !== undefined) return { kind: 'fall', ...fall };
  if (old) return { kind: 'stale', at: run.at, passed: run.passed, total: run.total };
  if (rise !== undefined) return { kind: 'rise', ...rise };
  return grownOf(state.line, now);
}

/** The watched moves in their order: the most failures, the deepest fall, the oldest run. */
function byConcern<Entry extends { readonly move: ProjectMove }>(entries: readonly Entry[]): Entry[] {
  const rank = (move: ProjectMove): number => WATCHED.indexOf(move.kind);
  return [...entries].sort(
    (left, right) =>
      rank(left.move) - rank(right.move) || failedOf(right.move) - failedOf(left.move) || changeOf(left.move) - changeOf(right.move) || atOf(left.move) - atOf(right.move),
  );
}

function hasRun<Project>(state: ProjectState<Project>): state is RanState<Project> {
  return state.glance?.run !== undefined;
}

function latestRunOf<Project>(ran: readonly RanState<Project>[]): number {
  return Math.max(...ran.map((state) => state.glance.run.at.getTime()));
}

function recentOf<Project>(state: RanState<Project>): ProjectMove {
  const run = state.glance.run;
  return { kind: 'recent', at: run.at, passed: run.passed, total: run.total, durationMs: run.durationMs };
}

const MOVING_GAUGES = ['cases', 'routes', 'quality'] as const satisfies readonly GaugeKey[];

function gaugeMoves(gauges: HomeTrends['gauges']) {
  return MOVING_GAUGES.flatMap((gauge) => {
    const trend = gauges[gauge];
    return trend === undefined || trend.change === 0 ? [] : [{ gauge, value: trend.values.at(-1)!, change: trend.change, values: trend.values, ...(trend.from !== undefined ? { from: trend.from } : {}) }];
  });
}

/** A coverage that fell while losing nothing it covered: more is expected of it, which is no regression. */
function onlyMoreExpected(move: { readonly gauge: MovingGauge; readonly change: number }, line: readonly ProjectSnapshot[], now: Date): boolean {
  if (move.change >= 0 || move.gauge === 'quality') return false;
  const gauge = move.gauge;
  const covered = windowOf(line, now).flatMap((snapshot) => {
    const ratio = snapshot.measures[gauge];
    return ratio === undefined || ratio.total === 0 ? [] : [ratio.covered];
  });
  return covered.length > 1 && covered.at(-1)! >= covered[0]!;
}

/** The snapshots of the last two weeks, preceded by the one they start from. */
function windowOf(line: readonly ProjectSnapshot[], now: Date): readonly ProjectSnapshot[] {
  const inside = line.findIndex((snapshot) => Date.parse(snapshot.at) >= now.getTime() - GAUGE_WINDOW_DAYS * DAY);
  return inside === -1 ? line.slice(-1) : line.slice(Math.max(0, inside - 1));
}

/** The scenarios gained over the same two weeks as the gauges, and their curve; none when there is no gain. */
function grownOf(line: readonly ProjectSnapshot[], now: Date): ProjectMove | undefined {
  const start = now.getTime() - 14 * DAY;
  const inside = line.findIndex((snapshot) => Date.parse(snapshot.at) >= start);
  if (inside === -1) return undefined;
  const values = line.slice(Math.max(0, inside - 1)).map((snapshot) => snapshot.measures.scenarios);
  const change = values.at(-1)! - values[0]!;
  const from = inside === 0 ? line[0]!.at : undefined;
  return change > 0 ? { kind: 'grown', scenarios: values.at(-1)!, change, values, ...(from !== undefined ? { from } : {}) } : undefined;
}

function changeOf(move: ProjectMove): number {
  return 'change' in move ? move.change : 0;
}

function failedOf(move: ProjectMove): number {
  return move.kind === 'failing' ? move.failingTheRun : 0;
}

function atOf(move: ProjectMove): number {
  return 'at' in move ? move.at.getTime() : 0;
}
