import { describe, expect, it } from 'vitest';
import type { PanelPoint, PanelTrack } from '../../../../../src/workspace/history/trends/history-panel';
import {
  axisScaleOf,
  changesReadingOf,
  chartLinesOf,
  comparedByDefaultOf,
  domainCardsOf,
  domainMetricOf,
  drawnLinesOf,
  isDenseChart,
  joinListOf,
  joinMarksWithinOf,
  legendOf,
  measureSeriesOf,
  measureValueOf,
  periodStartOf,
  periodSummaryOf,
  pointsInPeriodOf,
  pointTipOf,
  ratioTextOf,
  rangeBoundsOf,
  releasesWithinOf,
  tileChangeOf,
  timeAxisOf,
  trackNamedOf,
  versusBoundsOf,
  type ChartLine,
  type ShownJoin,
} from '../../../../../src/report/pages/shared/history/history-chart-view';
import { measureChangeOf, saidMeasureOf, shownMeasureOf } from '../../../../../src/report/pages/shared/history/history-measures';

const forms = { points: { one: '{change} pt', other: '{change} pts' }, count: '{change}', seconds: '{change} s', locale: 'en' };

const point = (at: string, values: PanelPoint['values'], domains: PanelPoint['domains'] = {}, extra: Partial<PanelPoint> = {}): PanelPoint => ({
  at,
  commit: null,
  branch: null,
  values,
  domains,
  ...extra,
});

const refund: PanelTrack = {
  name: 'feat/refund',
  main: 'main',
  forkAt: '2026-09-01T00:00:00.000Z',
  points: [
    point(
      '2026-06-01T00:00:00.000Z',
      { scenarios: 8, cases: 40, duration: 0 },
      { ordering: { scenarios: 4, cases: 50 }, billing: { scenarios: 4 } },
      { ratios: { cases: { covered: 8, total: 20 } } },
    ),
    point('2026-08-15T00:00:00.000Z', { scenarios: 10, cases: 45, duration: 1.5 }, { ordering: { scenarios: 6, cases: 55 }, billing: { scenarios: 4 } }),
    point(
      '2026-09-20T00:00:00.000Z',
      { scenarios: 12, cases: 44 },
      { ordering: { scenarios: 7, cases: 60 }, billing: { scenarios: 5 }, shipping: { scenarios: 1 } },
      { branch: 'feat/refund', commit: 'abcdef1234567', subject: 'Refund an order' },
    ),
    point(
      '2026-10-10T00:00:00.000Z',
      { scenarios: 14, cases: 47 },
      { ordering: { scenarios: 9, cases: 62 }, billing: { scenarios: 5 } },
      { ratios: { cases: { covered: 9, total: 19 } } },
    ),
  ],
};
const main: PanelTrack = {
  name: 'main',
  points: [
    point('2026-06-01T00:00:00.000Z', { scenarios: 8, cases: 40 }),
    point('2026-08-15T00:00:00.000Z', { scenarios: 10, cases: 45 }),
    point('2026-10-05T00:00:00.000Z', { scenarios: 11, cases: 46 }),
  ],
};
const lonely: PanelTrack = { name: 'spike', main: 'gone', points: [] };
const tracks = [refund, main, lonely];
const DAY = 86400000;
const lastOfRefund = Date.parse('2026-10-10T00:00:00.000Z');

describe('the curves the History panel shows', () => {
  it('takes the curve by its name, else the first', () => {
    expect([trackNamedOf(tracks, 'main').name, trackNamedOf(tracks, 'unknown').name]).toEqual(['main', 'feat/refund']);
  });

  it('compares a branch with main on its stack when main has a curve', () => {
    expect([comparedByDefaultOf(tracks, 'feat/refund'), comparedByDefaultOf(tracks, 'main'), comparedByDefaultOf(tracks, 'spike')]).toEqual(['main', null, null]);
  });

  it('counts the period back from the last point of the curve shown', () => {
    expect([periodStartOf(refund, 31), periodStartOf(refund, 92), periodStartOf(refund, null), periodStartOf(lonely, 31)]).toEqual([
      1788912000000,
      1783641600000,
      -Infinity,
      -Infinity,
    ]);
    expect([
      pointsInPeriodOf(refund.points, lastOfRefund - 31 * DAY).map((each) => each.at),
      pointsInPeriodOf(main.points, lastOfRefund - 92 * DAY).map((each) => each.at),
      pointsInPeriodOf(main.points, -Infinity).length,
    ]).toEqual([['2026-09-20T00:00:00.000Z', '2026-10-10T00:00:00.000Z'], ['2026-08-15T00:00:00.000Z', '2026-10-05T00:00:00.000Z'], 3]);
  });

  it('sums up the period by its points and the date of the first', () => {
    expect([periodSummaryOf(refund.points.slice(2)), periodSummaryOf(refund.points.slice(3)), periodSummaryOf([])]).toEqual([
      { count: 2, since: '2026-09-20T00:00:00.000Z' },
      { count: 1, since: '2026-10-10T00:00:00.000Z' },
      { count: 0, since: null },
    ]);
  });
});

describe('the values and their changes', () => {
  it('reads the measure of the project, else of the domain chosen, and leaves out a point without it', () => {
    expect([
      measureValueOf(refund.points[0]!, 'cases', null),
      measureValueOf(refund.points[0]!, 'cases', 'ordering'),
      measureValueOf(refund.points[0]!, 'cases', 'billing'),
      measureValueOf(refund.points[0]!, 'cases', 'shipping'),
      measureSeriesOf(refund.points, 'duration', null, -Infinity).map((entry) => [entry.point.at, entry.value]),
      measureSeriesOf(refund.points, 'scenarios', 'shipping', -Infinity).map((entry) => entry.value),
    ]).toEqual([
      40,
      50,
      undefined,
      undefined,
      [
        ['2026-06-01T00:00:00.000Z', 0],
        ['2026-08-15T00:00:00.000Z', 1.5],
      ],
      [1],
    ]);
  });

  it('writes a value as a share, a duration or a count', () => {
    expect([
      shownMeasureOf('cases', 44.6, 'en'),
      shownMeasureOf('green', 100, 'en'),
      shownMeasureOf('quality', 12.5, 'en'),
      shownMeasureOf('duration', 1.25, 'en'),
      shownMeasureOf('duration', 0, 'en'),
      shownMeasureOf('scenarios', 13.5, 'en'),
      saidMeasureOf('duration', 0, 'en'),
      saidMeasureOf('duration', 2, 'en'),
      saidMeasureOf('routes', 0, 'en'),
    ]).toEqual(['44.6%', '100%', '12.5%', '1.25 s', '0 s', '14', '< 0.1 s', '2 s', '0%']);
  });

  it('writes a decimal as the page\'s language writes it', () => {
    expect([shownMeasureOf('cases', 59.1, 'fr'), shownMeasureOf('duration', 1.5, 'fr'), measureChangeOf('cases', [40, 58.2], { ...forms, locale: 'fr' }).text]).toEqual(['59,1%', '1,5 s', '+18,2 pts']);
  });

  it('chooses the singular or the plural of a change as the page\'s language does, as the gauge does', () => {
    const inFrench = { ...forms, locale: 'fr' };
    expect([measureChangeOf('cases', [40, 41.5], inFrench).text, measureChangeOf('cases', [40, 41.5], forms).text]).toEqual(['+1,5 pt', '+1.5 pts']);
  });

  it('tells a change from the first value to the last, a rising duration as a fall', () => {
    expect([
      measureChangeOf('cases', [40], forms),
      measureChangeOf('cases', [40, 45, 41], forms),
      measureChangeOf('cases', [45, 44], forms),
      measureChangeOf('routes', [50, 50], forms),
      measureChangeOf('scenarios', [12, 9.96], forms),
      measureChangeOf('duration', [1.2, 1.55], forms),
      measureChangeOf('duration', [2, 1], forms),
    ]).toEqual([
      { text: '', down: false },
      { text: '+1 pt', down: false },
      { text: '−1 pt', down: true },
      { text: '0 pts', down: false },
      { text: '−2', down: true },
      { text: '+0.4 s', down: true },
      { text: '−1 s', down: false },
    ]);
  });

  it('takes the change the server told over the curve, from two points and without a domain', () => {
    const entries = measureSeriesOf(refund.points, 'scenarios', null, -Infinity);
    expect([tileChangeOf('scenarios', entries, 3, forms), tileChangeOf('scenarios', entries, undefined, forms), tileChangeOf('scenarios', entries.slice(0, 1), 3, forms)]).toEqual([
      { text: '+3', down: false },
      { text: '+6', down: false },
      { text: '', down: false },
    ]);
  });

  it('gives the counts behind a share of the project only', () => {
    expect([
      ratioTextOf(refund.points[0]!, 'cases', null),
      ratioTextOf(refund.points[0]!, 'cases', 'ordering'),
      ratioTextOf(refund.points[0]!, 'routes', null),
      ratioTextOf(refund.points[1]!, 'cases', null),
    ]).toEqual(['8/20', '', '', '']);
  });
});

describe('the chart', () => {
  const values = (lines: readonly ChartLine[]) => lines.map((line) => [line.kind, line.name, line.entries.map((entry) => entry.value)]);

  it('draws the compared curve whole, and the curve shown from the point before it left main', () => {
    expect([
      values(chartLinesOf(tracks, { track: 'feat/refund', compare: 'main', metric: 'scenarios', domain: null }, -Infinity)),
      values(chartLinesOf(tracks, { track: 'feat/refund', compare: null, metric: 'scenarios', domain: null }, -Infinity)),
      values(chartLinesOf(tracks, { track: 'main', compare: 'feat/refund', metric: 'cases', domain: null }, lastOfRefund - 92 * DAY)),
      values(chartLinesOf(tracks, { track: 'feat/refund', compare: 'gone', metric: 'scenarios', domain: null }, -Infinity)),
      values(chartLinesOf([{ ...refund, forkAt: '2026-11-01T00:00:00.000Z' }, main], { track: 'feat/refund', compare: 'main', metric: 'scenarios', domain: null }, -Infinity)),
    ]).toEqual([
      [
        ['compare', 'main', [8, 10, 11]],
        ['own', 'feat/refund', [10, 12, 14]],
      ],
      [['own', 'feat/refund', [8, 10, 12, 14]]],
      [
        ['compare', 'feat/refund', [45, 44, 47]],
        ['own', 'main', [45, 46]],
      ],
      [['own', 'feat/refund', [8, 10, 12, 14]]],
      [
        ['compare', 'main', [8, 10, 11]],
        ['own', 'feat/refund', []],
      ],
    ]);
  });

  it('hides a curve by its legend, keeps the legend for two curves, and shows dots under the hand past thirty points', () => {
    const lines = chartLinesOf(tracks, { track: 'feat/refund', compare: 'main', metric: 'scenarios', domain: null }, -Infinity);
    const many: ChartLine = { kind: 'own', name: 'main', entries: Array.from({ length: 31 }, (_, index) => ({ point: main.points[0]!, value: index })) };
    expect([
      drawnLinesOf(lines, { compare: true }).map((line) => line.kind),
      drawnLinesOf([...lines, { kind: 'own', name: 'empty', entries: [] }], {}).map((line) => line.name),
      legendOf(lines, { own: true }),
      legendOf(lines.slice(1), {}),
      isDenseChart(lines),
      isDenseChart([many]),
      isDenseChart([{ ...many, entries: many.entries.slice(1) }]),
    ]).toEqual([
      ['own'],
      ['main', 'feat/refund'],
      [
        { kind: 'own', name: 'feat/refund', off: true },
        { kind: 'compare', name: 'main', off: false },
      ],
      [],
      false,
      true,
      false,
    ]);
  });

  it('graduates the vertical axis on round steps', () => {
    expect([
      axisScaleOf([40, 47], 'cases', 'en'),
      axisScaleOf([90, 100], 'green', 'en'),
      axisScaleOf([8, 14], 'scenarios', 'en'),
      axisScaleOf([12, 12], 'scenarios', 'en'),
      axisScaleOf([0.4, 1.3], 'duration', 'en'),
      axisScaleOf([0, 0], 'duration', 'en'),
      axisScaleOf([120, 980], 'scenarios', 'en'),
    ]).toEqual([
      {
        low: 37.5,
        high: 50,
        step: 2.5,
        levels: [
          { value: 37.5, label: '37.5%' },
          { value: 40, label: '40%' },
          { value: 42.5, label: '42.5%' },
          { value: 45, label: '45%' },
          { value: 47.5, label: '47.5%' },
          { value: 50, label: '50%' },
        ],
      },
      {
        low: 85,
        high: 100,
        step: 5,
        levels: [
          { value: 85, label: '85%' },
          { value: 90, label: '90%' },
          { value: 95, label: '95%' },
          { value: 100, label: '100%' },
        ],
      },
      {
        low: 6,
        high: 16,
        step: 2,
        levels: [
          { value: 6, label: '6' },
          { value: 8, label: '8' },
          { value: 10, label: '10' },
          { value: 12, label: '12' },
          { value: 14, label: '14' },
          { value: 16, label: '16' },
        ],
      },
      {
        low: 12,
        high: 13,
        step: 1,
        levels: [
          { value: 12, label: '12' },
          { value: 13, label: '13' },
        ],
      },
      {
        low: 0,
        high: 1.5,
        step: 0.5,
        levels: [
          { value: 0, label: '0 s' },
          { value: 0.5, label: '0.5 s' },
          { value: 1, label: '1 s' },
          { value: 1.5, label: '1.5 s' },
        ],
      },
      {
        low: 0,
        high: 1,
        step: 0.25,
        levels: [
          { value: 0, label: '0 s' },
          { value: 0.25, label: '0.25 s' },
          { value: 0.5, label: '0.5 s' },
          { value: 0.75, label: '0.75 s' },
          { value: 1, label: '1 s' },
        ],
      },
      {
        low: 0,
        high: 1500,
        step: 500,
        levels: [
          { value: 0, label: '0' },
          { value: 500, label: '500' },
          { value: 1000, label: '1,000' },
          { value: 1500, label: '1,500' },
        ],
      },
    ]);
  });

  it('spans the time of the curves drawn, with the releases and the arrivals inside it', () => {
    const lines = chartLinesOf(tracks, { track: 'feat/refund', compare: 'main', metric: 'scenarios', domain: null }, -Infinity);
    const axis = timeAxisOf(lines)!;
    const joins: ShownJoin[] = [
      { at: '2026-05-01T00:00:00.000Z', service: 'catalog', details: { scenarios: '+12 scenarios' }, tip: 'catalog joined' },
      { at: '2026-08-01T00:00:00.000Z', service: 'shipping', details: { scenarios: '+5 scenarios', cases: '3/8 cases' }, tip: 'shipping joined' },
      { at: '2026-10-10T00:00:00.000Z', service: 'billing', details: {}, tip: 'billing joined' },
    ];
    const single = timeAxisOf([{ kind: 'own', name: 'main', entries: [{ point: main.points[2]!, value: 11 }] }])!;
    expect([
      axis,
      timeAxisOf([]),
      timeAxisOf([{ kind: 'own', name: 'empty', entries: [] }]),
      single,
      releasesWithinOf(
        [
          { name: 'v0.1.0', at: '2026-05-31T00:00:00.000Z' },
          { name: 'v0.2.0', at: '2026-09-01T00:00:00.000Z' },
          { name: 'v0.3.0', at: '2026-10-10T00:00:00.000Z' },
        ],
        axis,
      ).map((release) => release.name),
      joinMarksWithinOf(joins, axis).map((mark) => [mark.index, mark.join.service]),
      joinListOf(joins, axis, 'cases'),
      joinListOf(joins, null, 'cases'),
      joinListOf([{ at: '2026-10-05T00:00:00.000Z', service: 'catalog', details: { scenarios: '+3' }, tip: '' }], single, 'scenarios'),
    ]).toEqual([
      {
        first: 1780272000000,
        last: 1791590400000,
        span: 11318400000,
        ticks: ['2026-06-01T00:00:00.000Z', '2026-07-14T16:00:00.000Z', '2026-08-27T08:00:00.000Z', '2026-10-10T00:00:00.000Z'],
      },
      null,
      null,
      {
        first: 1791158400000,
        last: 1791158400000,
        span: 1,
        ticks: ['2026-10-05T00:00:00.000Z', '2026-10-05T00:00:00.000Z', '2026-10-05T00:00:00.000Z', '2026-10-05T00:00:00.001Z'],
      },
      ['v0.2.0', 'v0.3.0'],
      [
        [1, 'shipping'],
        [2, 'billing'],
      ],
      [
        { index: 1, service: 'shipping', at: '2026-08-01T00:00:00.000Z', detail: '3/8 cases' },
        { index: 2, service: 'billing', at: '2026-10-10T00:00:00.000Z' },
      ],
      [],
      [{ index: 0, service: 'catalog', at: '2026-10-05T00:00:00.000Z', detail: '+3' }],
    ]);
  });

  it('tells a point the change since the one before, unless a service arrived between them', () => {
    const entries = measureSeriesOf(refund.points, 'cases', null, -Infinity);
    const joins: ShownJoin[] = [{ at: '2026-09-01T00:00:00.000Z', service: 'shipping', details: {}, tip: 'shipping joined' }];
    expect([
      pointTipOf(entries, 0, joins, 'cases', forms),
      pointTipOf(entries, 1, joins, 'cases', forms),
      pointTipOf(entries, 2, joins, 'cases', forms),
      pointTipOf(entries, 3, joins, 'cases', forms),
      pointTipOf([entries[0]!, { point: refund.points[1]!, value: 40 }], 1, [], 'cases', forms),
    ]).toEqual([
      { before: '', arrivals: [] },
      { before: '+5 pts', arrivals: [] },
      { before: '', arrivals: ['shipping joined'] },
      { before: '+3 pts', arrivals: [] },
      { before: '', arrivals: [] },
    ]);
  });
});

describe('the domains and what changed', () => {
  it('measures the domains by the measure shown when they have it, else by the first they have', () => {
    expect([
      domainMetricOf('quality', ['scenarios', 'cases', 'quality']),
      domainMetricOf('routes', ['scenarios', 'cases', 'routes', 'quality']),
      domainMetricOf('green', ['scenarios', 'quality', 'green']),
      domainMetricOf('duration', ['duration']),
    ]).toEqual(['quality', 'cases', 'quality', 'scenarios']);
  });

  it('lists every domain the curve knew, with its values over the period, the largest move first', () => {
    const cards = (metric: string, start: number) => domainCardsOf(refund.points, metric, start, forms).map((card) => [card.name, card.values, card.moved]);
    expect([cards('scenarios', -Infinity), cards('cases', -Infinity), cards('scenarios', lastOfRefund - 31 * DAY)]).toEqual([
      [
        ['ordering', [4, 6, 7, 9], { text: '+5', down: false }],
        ['billing', [4, 4, 5, 5], { text: '+1', down: false }],
        ['shipping', [1], { text: '', down: false }],
      ],
      [['ordering', [50, 55, 60, 62], { text: '+12 pts', down: false }]],
      [
        ['ordering', [7, 9], { text: '+2', down: false }],
        ['billing', [5, 5], { text: '0', down: false }],
        ['shipping', [1], { text: '', down: false }],
      ],
    ]);
  });

  it('tells what changed between the first and last points of the range dragged, else of the period', () => {
    const bounds = (range: { from: string; to: string } | null, points = refund.points) => {
      const found = rangeBoundsOf(points, range);
      return found === null ? null : [found.from.at, found.to.at];
    };
    expect([
      bounds(null),
      bounds({ from: '2026-08-01T00:00:00.000Z', to: '2026-10-01T00:00:00.000Z' }),
      bounds({ from: '2026-08-01T00:00:00.000Z', to: '2026-09-01T00:00:00.000Z' }),
      bounds(null, refund.points.slice(3)),
    ]).toEqual([
      ['2026-06-01T00:00:00.000Z', '2026-10-10T00:00:00.000Z'],
      ['2026-08-15T00:00:00.000Z', '2026-09-20T00:00:00.000Z'],
      ['2026-06-01T00:00:00.000Z', '2026-10-10T00:00:00.000Z'],
      null,
    ]);
  });

  it('sets the last point of the compared curve against the last of the curve shown', () => {
    const versus = (track: string, compare: string | null) => {
      const found = versusBoundsOf(tracks, track, compare);
      return found === null ? null : [found.from.track, found.from.point.at, found.to.track, found.to.point.at];
    };
    expect([versus('feat/refund', 'main'), versus('feat/refund', null), versus('feat/refund', 'gone'), versus('spike', 'main'), versus('main', 'feat/refund')]).toEqual([
      ['main', '2026-10-05T00:00:00.000Z', 'feat/refund', '2026-10-10T00:00:00.000Z'],
      null,
      null,
      null,
      ['feat/refund', '2026-10-10T00:00:00.000Z', 'main', '2026-10-05T00:00:00.000Z'],
    ]);
  });

  it('reads against the other curve when chosen and possible, or when nothing changed over time', () => {
    const overTime = { from: refund.points[0]!, to: refund.points[3]! };
    const versus = { from: { track: 'main', point: main.points[2]! }, to: { track: 'feat/refund', point: refund.points[3]! } };
    expect([
      changesReadingOf('versus', overTime, versus),
      changesReadingOf('versus', overTime, null),
      changesReadingOf('time', overTime, versus),
      changesReadingOf('time', null, versus),
    ]).toEqual(['versus', 'time', 'time', 'versus']);
  });
});
