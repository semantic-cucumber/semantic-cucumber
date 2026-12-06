import { describe, expect, it } from 'vitest';
import type { PanelPoint } from '../../../../../src/workspace/history/trends/history-panel';
import type { HistoryContext, HistoryData } from '../../../../../src/report/pages/shared/history/history-chart-view';
import { HistoryPanelDrawer } from '../../../../../src/report/pages/shared/history/history-panel-drawer';
import type { HistoryPanelText } from '../../../../../src/report/pages/shared/history/history-panel-text';

const words: HistoryPanelText = {
  metrics: { scenarios: 'Scenarios', cases: 'Cases' },
  changes: { points: { one: '{change} pt', other: '{change} pts' }, count: '{change}', seconds: '{change} s', locale: 'en' },
  summary: { one: '{count} point on {track} since {date}', other: '{count} points on {track} since {date}' },
  domainsBy: 'Domains by {metric}',
  wholeProject: 'Whole project',
  previous: '{change} since the previous',
  range: 'From {from} to {to} on {track}',
  dragHint: 'drag to choose',
  versusRange: '{track} on {to} against {other} on {from}',
  against: 'Against {track}',
  unchanged: 'Nothing changed',
};
const context: HistoryContext = { words, periods: { month: 31, quarter: 92, all: null }, dateOf: (at) => `D${at.slice(5, 10)}`, changesServed: true };
const point = (at: string, scenarios: number, cases: number): PanelPoint => ({
  at: `${at}T00:00:00.000Z`,
  commit: null,
  branch: null,
  values: { scenarios, cases },
  domains: {},
});
const many = Array.from({ length: 40 }, (_, day) => point(`2026-10-${String((day % 28) + 1).padStart(2, '0')}`, day, day));
const data: HistoryData = {
  tracks: [
    { name: 'feat/refund', main: 'main', points: [point('2026-09-01', 8, 40), point('2026-10-01', 10, 45), point('2026-10-20', 12, 50)] },
    { name: 'main', points: many },
  ],
  metrics: ['scenarios', 'cases'],
  releases: [],
};
const drawer = (shown: Record<string, unknown> = {}) => new HistoryPanelDrawer(data, context, words, shown);

describe('the History panel as drawn, part by part', () => {
  it('opens on the first track and measure, over three months, compared with its main', () => {
    expect(drawer().choice).toEqual({
      track: 'feat/refund',
      metric: 'scenarios',
      period: 'quarter',
      domain: null,
      compare: 'main',
      hidden: {},
      range: null,
      changes: 'time',
    });
  });

  it('lights the period shown, a period once lit then left keeping an empty class, one never lit none', () => {
    const panel = drawer();
    panel.drawAll(960);
    expect(panel.drawn.periods).toEqual({ month: undefined, quarter: 'on', all: undefined });

    panel.choosePeriod('all');
    panel.drawAll(960);
    expect(panel.drawn.periods).toEqual({ month: undefined, quarter: '', all: 'on' });
  });

  it('keeps the density of the last curve drawn when nothing is left to draw', () => {
    const panel = drawer();
    panel.chooseTrack('main');
    panel.drawAll(960);
    expect(panel.drawn.dense).toBe(true);

    panel.toggleLine('own');
    panel.drawChart(panel.screenNow(), 960);
    expect(panel.drawn.chart?.chart.drawing).toBeNull();
    expect(panel.drawn.dense).toBe(true);
  });

  it('says what changed only for the range still asked, and asks again what it was not told', () => {
    const shown: Record<string, unknown> = {};
    const panel = drawer(shown);
    const first = panel.drawAll(960);
    expect(first).not.toBeNull();

    panel.choosePeriod('month');
    const second = panel.drawAll(960);
    panel.answerChanges(first!.key, [{ figure: '+1', title: 'late' }], true);
    expect(panel.drawn.changes.list?.said).toBeNull();

    panel.answerChanges(second!.key, [{ figure: '+2', title: 'on time' }], true);
    expect(panel.drawn.changes.list?.said?.items.map((item) => item.text)).toEqual(['on time']);
    expect(shown.changeList).toEqual(panel.drawn.changes.list?.said);
    expect(panel.drawAll(960)).toBeNull();
  });

  it('keeps saying the track compared once said, even when the reading has none', () => {
    const panel = drawer();
    panel.drawAll(960);
    expect(panel.drawn.changes.versus).toBe('Against main');

    panel.chooseCompared(null);
    panel.drawChanges(panel.screenNow());
    expect(panel.drawn.changes.shown?.versus).toBeNull();
    expect(panel.drawn.changes.versus).toBe('Against main');
  });

  it('places the tip of a point beside it, within the chart drawn', () => {
    const panel = drawer();
    panel.drawAll(600);
    const line = panel.drawn.chart!.chart.drawing!.lines.at(-1)!;
    panel.pointAt(line, 0, '500.0', '40.0');
    expect(panel.drawn.tip).toMatchObject({ left: '350px', top: '0px', hidden: false });

    panel.pointAt(line, 0, '100.0', '200.0');
    expect(panel.drawn.tip).toMatchObject({ left: '118px', top: '136px' });

    panel.pointLeft();
    expect(panel.drawn.tip?.hidden).toBe(true);
  });
});
