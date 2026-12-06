import type { ProjectGlance } from '../../../model/judgements/project/project-glance';
import { applicationChangeOf, type ChangedMeasure } from './application-changes';
import type { PanelJoin } from './history-panel';
import { GAUGE_WINDOW_DAYS, homeTrendsOf, SCENARIO_WINDOW_DAYS, type HomeTrends, type MeasuredPoint } from './home-trends';

const DAY = 24 * 60 * 60 * 1000;
import type { Ratio, SnapshotMeasures } from './project-snapshot';
import { shownPercent } from '../../../model/judgements/project/coverage/percent';

/** A service of the application: its history, and its last run, which stands for it when it has no history. */
export interface ServiceLine {
  readonly name: string;
  readonly points: readonly MeasuredPoint[];
  readonly lastRun?: ProjectGlance;
}

/** The application's sums, moment by moment, and where a service joined them. */
export interface ApplicationLine {
  readonly points: readonly MeasuredPoint[];
  readonly joins: readonly PanelJoin[];
}

/** An application's curves: its services' histories summed, then drawn as a project's are. */
export function applicationTrendsOf(services: readonly ServiceLine[], now: Date): HomeTrends | undefined {
  const line = applicationLineOf(services);
  const trends = homeTrendsOf(line.points, now, line.joins);
  if (trends === undefined) return undefined;
  const lines = services.map(pointsOf);
  const since = (days: number): string => new Date(now.getTime() - days * DAY).toISOString();
  const changed = (measure: ChangedMeasure, days: number): number | undefined => applicationChangeOf(lines, since(days), measure);
  const gauges = Object.fromEntries(
    Object.entries(trends.gauges).map(([key, trend]) => [key, { ...trend, change: changed(key as ChangedMeasure, GAUGE_WINDOW_DAYS) ?? trend.change }]),
  );
  const scenarios = trends.scenarios === undefined ? undefined : changed('scenarios', SCENARIO_WINDOW_DAYS);
  return { ...trends, gauges, ...(scenarios !== undefined ? { scenarios } : {}) };
}

/** The lines of the services as the curves count them, a service with no history standing for its last run. */
export function serviceLinesOf(services: readonly ServiceLine[]): MeasuredPoint[][] {
  return services.map(pointsOf);
}

/**
 * The sums at each moment a service was measured, from the oldest service's first point. A later service joins the
 * sums at its first point, and the jump it makes is said rather than hidden by cutting the past off. A service with
 * no history counts, as its gauges do, for its last run from that run on.
 */
export function applicationLineOf(services: readonly ServiceLine[]): ApplicationLine {
  const measured = services.flatMap((service) => {
    const points = pointsOf(service);
    return points.length === 0 ? [] : [{ name: service.name, points }];
  });
  if (measured.length === 0) return { points: [], joins: [] };
  const start = measured.map((service) => service.points[0]!.at).reduce((earliest, at) => (at < earliest ? at : earliest));
  const joins = measured.filter((service) => service.points[0]!.at > start).map((service) => ({ at: service.points[0]!.at, service: service.name, measures: service.points[0]!.measures }));
  const moments = [...new Set(measured.flatMap((service) => service.points.map((point) => point.at)))].sort();
  const points = moments.map((at) => ({ at, measures: summed(measured.flatMap((service) => lastAt(service.points, at) ?? [])) }));
  return { points, joins: joins.sort(byJoinMoment) };
}

function pointsOf(service: ServiceLine): MeasuredPoint[] {
  if (service.points.length > 0) return [...service.points].sort(byMoment);
  const last = service.lastRun === undefined ? undefined : lastRunPointOf(service.lastRun);
  return last === undefined ? [] : [last];
}

function lastRunPointOf(glance: ProjectGlance): MeasuredPoint | undefined {
  if (glance.run === undefined) return undefined;
  const ratio = (key: 'cases' | 'routes'): Ratio | undefined => {
    const gauge = glance.gauges.find((candidate) => candidate.key === key);
    return gauge?.covered === undefined || gauge.total === undefined ? undefined : { covered: gauge.covered, total: gauge.total };
  };
  const cases = ratio('cases');
  const routes = ratio('routes');
  return {
    at: glance.run.at.toISOString(),
    measures: {
      scenarios: glance.scenarios ?? 0,
      ...(cases !== undefined ? { cases } : {}),
      ...(routes !== undefined ? { routes } : {}),
      semanticPercent: glance.gauges.find((gauge) => gauge.key === 'quality')?.percent ?? 0,
    },
  };
}

/** The application's gauges at one moment, by the rule of its glance: sums of ratios, migration weighed by scenarios. */
function summed(points: readonly MeasuredPoint[]): SnapshotMeasures {
  const measures = points.map((point) => point.measures);
  const scenarios = measures.reduce((sum, service) => sum + service.scenarios, 0);
  const weighted = measures.reduce((sum, service) => sum + service.semanticPercent * service.scenarios, 0);
  const cases = ratioSum(measures.map((service) => service.cases));
  const routes = ratioSum(measures.map((service) => service.routes));
  return {
    scenarios,
    semanticPercent: scenarios === 0 ? 0 : shownPercent(weighted / scenarios),
    ...(cases !== undefined ? { cases } : {}),
    ...(routes !== undefined ? { routes } : {}),
  };
}

function ratioSum(ratios: readonly (Ratio | undefined)[]): Ratio | undefined {
  const known = ratios.filter((ratio): ratio is Ratio => ratio !== undefined);
  if (known.length === 0) return undefined;
  return { covered: known.reduce((sum, ratio) => sum + ratio.covered, 0), total: known.reduce((sum, ratio) => sum + ratio.total, 0) };
}

function lastAt(line: readonly MeasuredPoint[], at: string): MeasuredPoint | undefined {
  return line.filter((point) => point.at <= at).at(-1);
}

function byMoment(left: MeasuredPoint, right: MeasuredPoint): number {
  return left.at < right.at ? -1 : left.at > right.at ? 1 : 0;
}

function byJoinMoment(left: PanelJoin, right: PanelJoin): number {
  return left.at < right.at ? -1 : left.at > right.at ? 1 : 0;
}
