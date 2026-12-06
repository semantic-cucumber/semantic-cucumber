import type { PanelPeriod } from '../../../../workspace/history/trends/history-panel';
import {
  comparedByDefaultOf,
  domainMetricOf,
  historyChangeListOf,
  historyPanelScreenOf,
  historyTipOf,
  type ChartLine,
  type HistoryChangeItem,
  type HistoryChangeList,
  type HistoryChanges,
  type HistoryChart,
  type HistoryContext,
  type HistoryData,
  type HistoryDomains,
  type HistoryJoinLine,
  type HistoryMetricTile,
  type HistoryScreen,
  type HistoryState,
  type HistoryTip,
} from './history-chart-view';
import { tipPlaceOf } from './history-chart-geometry';
import type { HistoryPanelText } from './history-panel-text';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** What a button that lights up shows: lit, once lit then dimmed (an empty class), or never lit. */
export type Lit = 'on' | '' | undefined;

/** Each part of the panel as it was last drawn: a part is drawn again only by the gestures that redraw it. */
export interface DrawnPanel {
  readonly summary: { readonly text: string; readonly track: string } | null;
  readonly periods: Readonly<Record<string, Lit>>;
  readonly metrics: readonly HistoryMetricTile[] | null;
  readonly chart: { readonly chart: HistoryChart; readonly width: number; readonly generation: number } | null;
  readonly dense: boolean;
  readonly joins: { readonly joins: readonly HistoryJoinLine[]; readonly generation: number } | null;
  readonly changes: DrawnChanges;
  readonly domains: { readonly domains: HistoryDomains; readonly generation: number } | null;
  readonly tip: { readonly said: HistoryTip; readonly left: string; readonly top: string; readonly hidden: boolean } | null;
  readonly lit: { readonly generation: number; readonly index: number } | null;
}

export interface DrawnChanges {
  readonly hidden: boolean;
  readonly shown: HistoryChanges | null;
  readonly versus: string | null;
  readonly modes: Readonly<Record<string, Lit>>;
  readonly list: { readonly key: string; readonly said: HistoryChangeList | null; readonly generation: number } | null;
}

/** What changed between two points, still to ask the server. */
export interface ChangesQuestion {
  readonly key: string;
  readonly from: { readonly track: string; readonly at: string };
  readonly to: { readonly track: string; readonly at: string };
}

const NOT_DRAWN: DrawnPanel = {
  summary: null,
  periods: {},
  metrics: null,
  chart: null,
  dense: false,
  joins: null,
  changes: { hidden: true, shown: null, versus: null, modes: {}, list: null },
  domains: null,
  tip: null,
  lit: null,
};

function lit(was: Lit, on: boolean): Lit {
  return on ? 'on' : was === undefined ? undefined : '';
}

/**
 * The History panel's state: what the reader chose, and each part as last drawn. A gesture redraws only the
 * parts it concerns, the others keeping what they showed. `shown` is told what the page shows, for its guard.
 */
export class HistoryPanelDrawer {
  readonly choice: Mutable<HistoryState>;
  private drawnParts: DrawnPanel = NOT_DRAWN;
  private generation = 0;
  private readonly told = new Map<string, readonly HistoryChangeItem[]>();

  constructor(
    private readonly data: HistoryData,
    private readonly context: HistoryContext,
    private readonly words: HistoryPanelText,
    private readonly shown: Record<string, unknown>,
  ) {
    const track = data.tracks[0]!.name;
    this.choice = {
      track,
      metric: data.metrics[0]!,
      period: 'quarter',
      domain: null,
      compare: comparedByDefaultOf(data.tracks, track),
      hidden: {},
      range: null,
      changes: 'time',
    };
  }

  get drawn(): DrawnPanel {
    return this.drawnParts;
  }

  screenNow(): HistoryScreen {
    return historyPanelScreenOf(this.data, this.choice, this.context);
  }

  /** Every part, as when the panel opens or the period, the track or the domain changes. */
  drawAll(width: number): ChangesQuestion | null {
    const screen = this.screenNow();
    this.drawSummary(screen);
    this.drawMetrics(screen);
    this.drawChart(screen, width);
    this.drawJoins(screen);
    const question = this.drawChanges(screen);
    this.drawDomains(screen);
    return question;
  }

  drawSummary(screen: HistoryScreen): void {
    this.shown.summary = screen.summary;
    const periods = Object.fromEntries(['month', 'quarter', 'all'].map((period) => [period, lit(this.drawnParts.periods[period], period === screen.period)]));
    this.update({ summary: { text: screen.summary, track: screen.track }, periods });
  }

  drawMetrics(screen: HistoryScreen): void {
    this.shown.metrics = screen.metrics;
    this.update({ metrics: screen.metrics });
  }

  drawChart(screen: HistoryScreen, width: number): void {
    this.shown.chart = screen.chart;
    // A chart with nothing to draw keeps the density of the last one: only a drawing says it.
    const dense = screen.chart.drawing === null ? this.drawnParts.dense : screen.chart.drawing.dense;
    this.update({ chart: { chart: screen.chart, width, generation: ++this.generation }, dense });
  }

  drawJoins(screen: HistoryScreen): void {
    this.shown.joins = screen.joins;
    this.update({ joins: { joins: screen.joins, generation: ++this.generation } });
  }

  drawDomains(screen: HistoryScreen): void {
    this.shown.domains = screen.domains;
    this.update({ domains: { domains: screen.domains, generation: ++this.generation } });
  }

  /** What changed, said at once when the server already told it; otherwise the question to ask it. */
  drawChanges(screen: HistoryScreen): ChangesQuestion | null {
    const changes = screen.changes;
    const drawn = this.drawnParts.changes;
    if (changes === null) {
      this.update({ changes: { ...drawn, hidden: true } });
      return null;
    }
    this.shown.changes = changes;
    if (changes.versus !== null) this.shown.against = changes.versus;
    const { from, to } = changes.request;
    const key = `${from.track}|${from.at}|${to.track}|${to.at}`;
    const modes = Object.fromEntries(['time', 'versus'].map((mode) => [mode, lit(drawn.modes[mode], mode === changes.reading)]));
    // The list keeps what it said until the answer for the new range arrives.
    const list = drawn.list === null ? { key, said: null, generation: 0 } : { ...drawn.list, key };
    this.update({ changes: { hidden: false, shown: changes, versus: changes.versus ?? drawn.versus, modes, list } });
    const known = this.told.get(key);
    if (known === undefined) return { key, from, to };
    this.sayChanges(key, known);
    return null;
  }

  /** The server's answer, said if the list still waits for that range. */
  answerChanges(key: string, items: readonly HistoryChangeItem[], remembered: boolean): void {
    if (remembered) this.told.set(key, items);
    if (this.drawnParts.changes.list?.key !== key) return;
    this.sayChanges(key, items);
  }

  private sayChanges(key: string, items: readonly HistoryChangeItem[]): void {
    const said = historyChangeListOf(items, this.words);
    this.shown.changeList = said;
    this.update({ changes: { ...this.drawnParts.changes, list: { key, said, generation: ++this.generation } } });
  }

  pointAt(line: ChartLine, index: number, cx: string, cy: string): void {
    const said = historyTipOf(line, index, this.data, this.choice, this.context);
    this.shown.tip = said;
    this.update({ tip: { said, ...tipPlaceOf(this.drawnParts.chart?.width ?? 0, cx, cy), hidden: false } });
  }

  pointLeft(): void {
    const tip = this.drawnParts.tip;
    if (tip !== null) this.update({ tip: { ...tip, hidden: true } });
  }

  /** A join of the list under the hand lights its line on the chart drawn at that moment. */
  lightJoin(index: number, on: boolean): void {
    const generation = this.drawnParts.chart?.generation ?? -1;
    this.update({ lit: on ? { generation, index } : null });
  }

  chooseTrack(track: string): void {
    Object.assign(this.choice, { track, domain: null, range: null, compare: comparedByDefaultOf(this.data.tracks, track), hidden: {} });
  }

  chooseCompared(compare: string | null): void {
    Object.assign(this.choice, { compare, hidden: {} });
  }

  choosePeriod(period: PanelPeriod): void {
    Object.assign(this.choice, { period, range: null });
  }

  chooseReading(reading: 'time' | 'versus'): void {
    this.choice.changes = reading;
  }

  toggleLine(kind: string): void {
    this.choice.hidden = { ...this.choice.hidden, [kind]: !this.choice.hidden[kind] };
  }

  clearDomain(): void {
    this.choice.domain = null;
  }

  chooseDomain(domain: string, metric: string): void {
    Object.assign(this.choice, { domain: this.choice.domain === domain ? null : domain, metric });
  }

  /** A measure chosen keeps the domain only where the domains measure it. */
  chooseMetric(metric: string): void {
    this.choice.metric = metric;
    if (domainMetricOf(metric, this.data.metrics) !== metric) this.choice.domain = null;
  }

  /** The measure the address names, when the panel has it. */
  readMetric(metric: string | undefined): void {
    if (metric !== undefined && this.data.metrics.includes(metric)) this.choice.metric = metric;
  }

  chooseRange(from: number, to: number): void {
    Object.assign(this.choice, {
      range: { from: new Date(Math.min(from, to)).toISOString(), to: new Date(Math.max(from, to)).toISOString() },
      changes: 'time',
    });
  }

  private update(parts: Partial<DrawnPanel>): void {
    this.drawnParts = { ...this.drawnParts, ...parts };
  }
}
