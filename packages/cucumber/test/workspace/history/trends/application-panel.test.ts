import { describe, expect, it } from 'vitest';
import { applicationPanelOf } from '../../../../src/workspace/history/trends/application-panel';
import type { MeasuredPoint } from '../../../../src/workspace/history/trends/home-trends';

const now = new Date('2026-10-20T12:00:00Z');
const daysAgo = (days: number): string => new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
const point = (days: number, scenarios: number, cases: [number, number], semanticPercent: number): MeasuredPoint => ({
  at: daysAgo(days),
  measures: { scenarios, cases: { covered: cases[0], total: cases[1] }, semanticPercent },
});

describe("an application's History panel", () => {
  const services = [
    { name: 'api', points: [point(10, 100, [40, 100], 50), point(4, 110, [60, 100], 60)] },
    { name: 'front', points: [point(2, 12, [5, 10], 80)] },
  ];

  it('draws one curve named after the application, its services summed at each moment', () => {
    const panel = applicationPanelOf('Acme', services);

    expect(panel?.tracks.map((track) => track.name)).toEqual(['Acme']);
    expect(panel?.tracks[0]?.points.map((shown) => [shown.at, shown.values])).toEqual([
      [daysAgo(10), { scenarios: 100, cases: 40, quality: 50 }],
      [daysAgo(4), { scenarios: 110, cases: 60, quality: 60 }],
      [daysAgo(2), { scenarios: 122, cases: 59.1, quality: 62 }],
    ]);
    expect(panel?.metrics).toEqual(['scenarios', 'cases', 'quality']);
  });

  it('keeps beside each sum in percent the counts summed', () => {
    expect(applicationPanelOf('Acme', services)?.tracks[0]?.points.at(-1)?.ratios).toEqual({ cases: { covered: 65, total: 110 } });
  });

  it('carries each service joining the curve, with what it brought', () => {
    expect(applicationPanelOf('Acme', services)?.joins).toEqual([{ at: daysAgo(2), service: 'front', measures: { scenarios: 12, cases: { covered: 5, total: 10 }, semanticPercent: 80 } }]);
  });

  it('tells, for each period of the panel, how far each measure moved, every service from its arrival', () => {
    // Over any period here, from (40 + 5) / 110 to (60 + 5) / 110 for the cases, from (50 × 100 + 80 × 12) / 112 to
    // (60 × 110 + 80 × 12) / 122 for the migration, from 100 + 12 to 110 + 12 scenarios.
    const moved = { scenarios: 10, cases: 18.2, quality: 8.8 };

    expect(applicationPanelOf('Acme', services)?.changes).toEqual({ month: moved, quarter: moved, all: moved });
  });

  it('has nothing to draw from a single moment', () => {
    expect(applicationPanelOf('Acme', [{ name: 'api', points: [point(3, 10, [1, 2], 50)] }])).toBeUndefined();
  });
});
