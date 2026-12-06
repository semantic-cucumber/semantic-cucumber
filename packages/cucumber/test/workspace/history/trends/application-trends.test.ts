import { describe, expect, it } from 'vitest';
import { applicationLineOf, applicationTrendsOf } from '../../../../src/workspace/history/trends/application-trends';
import type { MeasuredPoint } from '../../../../src/workspace/history/trends/home-trends';
import type { ProjectGlance } from '../../../../src/model/judgements/project/project-glance';

const now = new Date('2026-10-20T12:00:00Z');
const daysAgo = (days: number): string => new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
const point = (days: number, scenarios: number, cases: [number, number], semanticPercent = 50): MeasuredPoint => ({
  at: daysAgo(days),
  measures: { scenarios, cases: { covered: cases[0], total: cases[1] }, semanticPercent },
});

const service = (name: string, points: readonly MeasuredPoint[], lastRun?: ProjectGlance) => ({ name, points, ...(lastRun !== undefined ? { lastRun } : {}) });
const sums = (services: Parameters<typeof applicationLineOf>[0]) => applicationLineOf(services).points;

describe("an application's curves", () => {
  it('sums its services at each moment one of them was measured, the others counting for their last point', () => {
    const api = [point(10, 100, [40, 100]), point(4, 110, [60, 100])];
    const front = [point(8, 10, [0, 10]), point(2, 12, [5, 10])];

    expect(sums([service('api', api), service('front', front)]).map(({ at, measures }) => [at, measures.cases])).toEqual([
      [daysAgo(10), { covered: 40, total: 100 }],
      [daysAgo(8), { covered: 40, total: 110 }],
      [daysAgo(4), { covered: 60, total: 110 }],
      [daysAgo(2), { covered: 65, total: 110 }],
    ]);
  });

  it('starts at its oldest service, a later one joining the curve at its first point', () => {
    const api = [point(10, 100, [80, 100]), point(9, 100, [81, 100])];
    const front = [point(5, 10, [0, 10])];
    const line = applicationLineOf([service('api', api), service('front', front)]);

    expect(line.points.map(({ at, measures }) => [at, measures.cases])).toEqual([
      [daysAgo(10), { covered: 80, total: 100 }],
      [daysAgo(9), { covered: 81, total: 100 }],
      [daysAgo(5), { covered: 81, total: 110 }],
    ]);
    expect(line.joins).toEqual([{ at: daysAgo(5), service: 'front', measures: { scenarios: 10, cases: { covered: 0, total: 10 }, semanticPercent: 50 } }]);
  });

  it('counts a service with no history for its last run, from that run on, so that its last point is the gauge', () => {
    const api = [point(10, 100, [40, 100]), point(4, 110, [60, 100])];
    const notifications: ProjectGlance = {
      scenarios: 24,
      run: { passed: 24, failingTheRun: 0, failingByStatus: [], total: 24, executions: 24, variants: 0, durationMs: 1000, at: new Date(daysAgo(1)), failing: [] },
      gauges: [
        { key: 'cases', percent: 7, covered: 1, total: 14 },
        { key: 'quality', percent: 45 },
      ],
    };
    const line = applicationLineOf([service('api', api), service('notifications', [], notifications)]);

    expect(line.points.at(-1)).toEqual({ at: daysAgo(1), measures: { scenarios: 134, cases: { covered: 61, total: 114 }, semanticPercent: 49.1 } });
    expect(line.joins).toEqual([{ at: daysAgo(1), service: 'notifications', measures: { scenarios: 24, cases: { covered: 1, total: 14 }, semanticPercent: 45 } }]);
  });

  it('weighs the migration by each service scenarios, never a mean of percentages', () => {
    const line = sums([service('api', [point(3, 90, [1, 1], 80)]), service('front', [point(3, 10, [1, 1], 0)])]);

    expect(line[0]?.measures).toMatchObject({ scenarios: 100, semanticPercent: 72 });
  });

  it('adds the routes only of the services that have some', () => {
    const front: MeasuredPoint = { at: daysAgo(3), measures: { scenarios: 5, semanticPercent: 20 } };
    const api: MeasuredPoint = { at: daysAgo(3), measures: { scenarios: 5, routes: { covered: 3, total: 4 }, semanticPercent: 20 } };

    expect(sums([service('front', [front]), service('api', [api])])[0]?.measures.routes).toEqual({ covered: 3, total: 4 });
  });

  it('leaves out a service that never ran, as its gauges do', () => {
    const line = applicationLineOf([service('api', [point(3, 10, [1, 2])]), service('user', [])]);

    expect(line.points).toHaveLength(1);
    expect(line.joins).toEqual([]);
  });

  it('draws the sums as a project draws its own history, a service joining it marked where it joined', () => {
    const trends = applicationTrendsOf([service('api', [point(10, 100, [40, 100]), point(4, 110, [60, 100])]), service('front', [point(8, 10, [0, 10]), point(2, 12, [5, 10])])], now);

    expect(trends?.gauges.cases).toEqual({ values: [40, 36.4, 54.5, 59.1], change: 22.7, joins: [{ index: 1, services: ['front'] }], from: daysAgo(10) });
    expect(trends?.scenarios).toBe(12);
    expect(trends?.joins).toEqual([{ at: daysAgo(8), service: 'front', measures: { scenarios: 10, cases: { covered: 0, total: 10 }, semanticPercent: 50 } }]);
  });

  it('does not count a service joining in how far its gauges and its scenarios moved', () => {
    const trends = applicationTrendsOf([service('api', [point(10, 100, [40, 100]), point(4, 110, [60, 100])]), service('front', [point(2, 12, [5, 10])])], now);

    // From (40 + 5) / 110, the front counted at its arrival, to (60 + 5) / 110: 40.9 % to 59.1 %.
    expect(trends?.gauges.cases).toEqual({ values: [40, 60, 59.1], change: 18.2, joins: [{ index: 2, services: ['front'] }], from: daysAgo(10) });
    expect(trends?.scenarios).toBe(10);
  });
});

describe("how far an application's gauges moved: each service from where it stood when the window opened, or from its arrival", () => {
  it('leaves the change unmoved on the day a service arrives, though the gauge falls', () => {
    const trends = applicationTrendsOf([service('A', [point(13, 100, [50, 100])]), service('B', [point(1, 50, [10, 50])])], now);

    expect(trends?.gauges.cases?.values).toEqual([50, 40]);
    expect(trends?.gauges.cases?.change).toBe(0);
    expect(trends?.scenarios).toBe(0);
  });

  it('counts what every service gained since it was there, the newcomer included', () => {
    const trends = applicationTrendsOf(
      [service('A', [point(13, 100, [50, 100]), point(1, 100, [60, 100])]), service('B', [point(4, 50, [10, 50]), point(1, 50, [20, 50])])],
      now,
    );

    // From (50 + 10) / 150 = 40 % to (60 + 20) / 150 = 53.3 %.
    expect(trends?.gauges.cases?.change).toBe(13.3);
  });

  it('counts a measure a service starts to take from its first value, not as a gain', () => {
    const routes = (days: number, covered: number, total: number): MeasuredPoint => ({ at: daysAgo(days), measures: { scenarios: 10, routes: { covered, total }, semanticPercent: 50 } });
    const unmeasured = (days: number): MeasuredPoint => ({ at: daysAgo(days), measures: { scenarios: 10, semanticPercent: 50 } });
    const trends = applicationTrendsOf([service('front', [routes(10, 1, 10), routes(2, 2, 10)]), service('api', [unmeasured(10), routes(4, 5, 10)])], now);

    // From (1 + 5) / 20 = 30 % to (2 + 5) / 20 = 35 %.
    expect(trends?.gauges.routes?.change).toBe(5);
  });

  it('weighs the migration of each service by its scenarios, at both ends', () => {
    const trends = applicationTrendsOf([service('api', [point(10, 100, [40, 100], 50), point(4, 110, [60, 100], 60)]), service('front', [point(2, 12, [5, 10], 80)])], now);

    // From (50 × 100 + 80 × 12) / 112 = 53.2 % to (60 × 110 + 80 × 12) / 122 = 62.0 %.
    expect(trends?.gauges.quality?.change).toBe(8.8);
  });
});
