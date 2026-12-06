import type { PanelPeriod, PanelPoint, PanelTrack, Release } from '../../../../workspace/history/trends/history-panel';
import type { HistoryPanelText } from './history-panel-text';
import { isPercentMetric, measureChangeOf, saidMeasureOf, shownMeasureOf, type ChangeForms, type MeasureChange } from './history-measures';

/** A point of a curve with the value it draws for the measure shown. */
export interface ChartEntry {
  readonly point: PanelPoint;
  readonly value: number;
}

/** A service entering an application's curve, as the panel's script receives it. */
export interface ShownJoin {
  readonly at: string;
  readonly service: string;
  readonly details: Readonly<Record<string, string>>;
  readonly tip: string;
}

/** What the reader chose on the panel, which the curves follow. */
export interface ChartChoice {
  readonly track: string;
  readonly compare: string | null;
  readonly metric: string;
  readonly domain: string | null;
}

export interface ChartLine {
  readonly kind: 'compare' | 'own';
  readonly name: string;
  readonly entries: readonly ChartEntry[];
}

export interface LegendItem {
  readonly kind: 'compare' | 'own';
  readonly name: string;
  readonly off: boolean;
}

export interface AxisScale {
  readonly low: number;
  readonly high: number;
  readonly step: number;
  readonly levels: readonly { readonly value: number; readonly label: string }[];
}

/** The time the curves span, in milliseconds, and the dates written under them. */
export interface TimeAxis {
  readonly first: number;
  readonly last: number;
  readonly span: number;
  readonly ticks: readonly string[];
}

export interface PointTip {
  readonly before: string;
  readonly arrivals: readonly string[];
}

export interface DomainCard {
  readonly name: string;
  readonly values: readonly number[];
  readonly moved: MeasureChange;
}

export interface TrackPoint {
  readonly track: string;
  readonly point: PanelPoint;
}

export interface VersusBounds {
  readonly from: TrackPoint;
  readonly to: TrackPoint;
}

export interface RangeBounds {
  readonly from: PanelPoint;
  readonly to: PanelPoint;
}

/** What the History panel's script receives of the server. */
export interface HistoryData {
  readonly tracks: readonly PanelTrack[];
  readonly metrics: readonly string[];
  readonly releases: readonly Release[];
  readonly joins?: readonly ShownJoin[];
  readonly changes?: Readonly<Record<PanelPeriod, Readonly<Record<string, number | undefined>>>>;
}

/** What the reader chose on the panel. */
export interface HistoryState {
  readonly track: string;
  readonly metric: string;
  readonly period: PanelPeriod;
  readonly domain: string | null;
  readonly compare: string | null;
  readonly hidden: Readonly<Record<string, boolean>>;
  readonly range: { readonly from: string; readonly to: string } | null;
  readonly changes: 'time' | 'versus';
}

/** What the panel's screen is said with: its words, the days of each period, the date of an instant, the server's address for what changed. */
export interface HistoryContext {
  readonly words: HistoryPanelText;
  readonly periods: Readonly<Record<PanelPeriod, number | null>>;
  readonly dateOf: (at: string) => string;
  readonly changesServed: boolean;
}

export interface HistoryMetricTile {
  readonly metric: string;
  readonly label: string;
  readonly value: string;
  readonly counts: string | null;
  readonly change: string;
  readonly down: boolean;
  readonly on: boolean;
}

export interface HistoryDrawing {
  readonly lines: readonly ChartLine[];
  readonly dense: boolean;
  readonly scale: AxisScale;
  readonly axis: TimeAxis;
  readonly ticks: readonly { readonly at: string; readonly date: string }[];
  readonly releases: readonly Release[];
  readonly joinMarks: readonly { readonly index: number; readonly number: string; readonly service: string; readonly at: string }[];
  readonly selection: { readonly from: string; readonly to: string } | null;
}

export interface HistoryChart {
  readonly legend: readonly LegendItem[];
  readonly domain: string | null;
  readonly drawing: HistoryDrawing | null;
}

export interface HistoryJoinLine {
  readonly index: number;
  readonly number: string;
  readonly service: string;
  readonly date: string;
  readonly detail: string | null;
}

export interface HistoryChanges {
  readonly versus: string | null;
  readonly reading: 'time' | 'versus';
  readonly range: string;
  readonly request: { readonly from: { readonly track: string; readonly at: string }; readonly to: { readonly track: string; readonly at: string } };
}

export interface HistoryDomainCard {
  readonly name: string;
  readonly value: string;
  readonly change: string;
  readonly down: boolean;
  readonly values: readonly number[];
  readonly on: boolean;
}

export interface HistoryDomains {
  readonly metric: string;
  readonly by: string;
  readonly shown: boolean;
  readonly cards: readonly HistoryDomainCard[];
}

/** Everything the History panel shows for what the reader chose. */
export interface HistoryScreen {
  readonly summary: string;
  readonly period: PanelPeriod;
  readonly track: string;
  readonly metrics: readonly HistoryMetricTile[];
  readonly chart: HistoryChart;
  readonly joins: readonly HistoryJoinLine[];
  readonly changes: HistoryChanges | null;
  readonly domains: HistoryDomains;
}

export interface HistoryTip {
  readonly date: string;
  readonly branch: string;
  readonly measure: string;
  readonly value: string;
  readonly counts: string | null;
  readonly previous: string | null;
  readonly arrivals: readonly string[];
  readonly commit: string | null;
  readonly subject: string | null;
}

export interface HistoryChangeItem {
  readonly figure: string;
  readonly title: string;
  readonly detail?: string;
  readonly down?: boolean;
}

export interface HistoryChangeList {
  readonly quiet: string | null;
  readonly items: readonly { readonly figure: string; readonly down: boolean; readonly text: string; readonly note: string | null }[];
}

export function trackNamedOf(tracks: readonly PanelTrack[], name: string): PanelTrack {
  return tracks.find((track) => track.name === name) ?? tracks[0]!;
}

// A branch is compared with main on its own stack by default: what it brings is the question before merging it.
export function comparedByDefaultOf(tracks: readonly PanelTrack[], name: string): string | null {
  const main = trackNamedOf(tracks, name).main;
  return main !== undefined && tracks.some((track) => track.name === main) ? main : null;
}

export function periodStartOf(track: PanelTrack, days: number | null): number {
  const last = track.points.at(-1);
  return days === null || last === undefined ? -Infinity : Date.parse(last.at) - days * 86400000;
}

export function pointsInPeriodOf(points: readonly PanelPoint[], start: number): PanelPoint[] {
  return points.filter((point) => Date.parse(point.at) >= start);
}

export function periodSummaryOf(points: readonly PanelPoint[]): { readonly count: number; readonly since: string | null } {
  return { count: points.length, since: points[0]?.at ?? null };
}

export function measureValueOf(point: PanelPoint, metric: string, domain: string | null): number | undefined {
  if (domain === null) return (point.values as Record<string, number | undefined>)[metric];
  const measured = point.domains[domain] as Record<string, number | undefined> | undefined;
  return measured === undefined ? undefined : measured[metric];
}

export function measureSeriesOf(points: readonly PanelPoint[], metric: string, domain: string | null, start: number): ChartEntry[] {
  return pointsInPeriodOf(points, start).flatMap((point) => {
    const value = measureValueOf(point, metric, domain);
    return value === undefined ? [] : [{ point, value }];
  });
}

// Where the server told how far a measure moved, the curve's ends are not read again: an application's services arrive.
export function tileChangeOf(metric: string, entries: readonly ChartEntry[], told: number | undefined, forms: ChangeForms): MeasureChange {
  if (told === undefined || entries.length < 2)
    return measureChangeOf(
      metric,
      entries.map((entry) => entry.value),
      forms,
    );
  return measureChangeOf(metric, [0, told], forms);
}

export function ratioTextOf(point: PanelPoint, metric: string, domain: string | null): string {
  const ratio =
    domain === null && point.ratios !== undefined ? (point.ratios as Record<string, { covered: number; total: number } | undefined>)[metric] : undefined;
  return ratio === undefined ? '' : `${ratio.covered}/${ratio.total}`;
}

export function chartLinesOf(tracks: readonly PanelTrack[], choice: ChartChoice, start: number): ChartLine[] {
  const shown = trackNamedOf(tracks, choice.track);
  let own = measureSeriesOf(shown.points, choice.metric, choice.domain, start);
  const lines: ChartLine[] = [];
  const compared = choice.compare === null ? undefined : tracks.find((track) => track.name === choice.compare);
  if (compared !== undefined) {
    const fork = choice.compare === shown.main ? shown.forkAt : undefined;
    if (fork !== undefined) {
      const parted = own.findIndex((entry) => entry.point.at >= fork);
      own = parted === -1 ? [] : own.slice(Math.max(0, parted - 1));
    }
    lines.push({ kind: 'compare', name: compared.name, entries: measureSeriesOf(compared.points, choice.metric, choice.domain, start) });
  }
  lines.push({ kind: 'own', name: choice.track, entries: own });
  return lines;
}

export function drawnLinesOf(lines: readonly ChartLine[], hidden: Readonly<Record<string, boolean>>): ChartLine[] {
  return lines.filter((line) => hidden[line.kind] !== true && line.entries.length > 0);
}

export function legendOf(lines: readonly ChartLine[], hidden: Readonly<Record<string, boolean>>): LegendItem[] {
  if (lines.length < 2) return [];
  return [...lines].reverse().map((line) => ({ kind: line.kind, name: line.name, off: hidden[line.kind] === true }));
}

// Past a few dozen points, a dot each turns the curve into beads: they show under the hand only.
export function isDenseChart(drawn: readonly ChartLine[]): boolean {
  return Math.max(...drawn.map((line) => line.entries.length)) > 30;
}

// Graduations on round values (10, 20, 25, 50…) rather than wherever the extremes fall.
export function axisScaleOf(values: readonly number[], metric: string, locale: string): AxisScale {
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  const floor = Math.max(0, lowest - (highest - lowest) * 0.15);
  let ceiling = highest + (highest - lowest) * 0.15 || highest + 1;
  if (isPercentMetric(metric)) ceiling = Math.min(100, ceiling);
  const raw = (ceiling - floor) / 4 || 1;
  const magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = Math.max(
    metric === 'duration' ? 0 : 1,
    [1, 2, 2.5, 5, 10].map((factor) => factor * magnitude).find((candidate) => candidate >= raw)!,
  );
  const low = Math.floor(floor / step) * step;
  let high = Math.ceil(ceiling / step) * step;
  if (high === low) high = low + step;
  const levels: { value: number; label: string }[] = [];
  for (let level = low; level <= high + step / 2; level += step) levels.push({ value: level, label: shownMeasureOf(metric, Math.round(level * 100) / 100, locale) });
  return { low, high, step, levels };
}

export function timeAxisOf(drawn: readonly ChartLine[]): TimeAxis | null {
  const times = drawn.flatMap((line) => line.entries.map((entry) => Date.parse(entry.point.at)));
  if (times.length === 0) return null;
  const first = Math.min(...times);
  const last = Math.max(...times);
  const span = last - first || 1;
  const ticks = [0, 1, 2, 3].map((index) => new Date(first + (span * index) / 3).toISOString());
  return { first, last, span, ticks };
}

export function releasesWithinOf(releases: readonly Release[], axis: TimeAxis): Release[] {
  return releases.filter((release) => Date.parse(release.at) >= axis.first && Date.parse(release.at) <= axis.last);
}

export function joinMarksWithinOf(joins: readonly ShownJoin[], axis: TimeAxis): { readonly join: ShownJoin; readonly index: number }[] {
  return joins.map((join, index) => ({ join, index })).filter(({ join }) => Date.parse(join.at) >= axis.first && Date.parse(join.at) <= axis.last);
}

export function joinListOf(
  joins: readonly ShownJoin[],
  axis: TimeAxis | null,
  metric: string,
): { readonly index: number; readonly service: string; readonly at: string; readonly detail?: string }[] {
  if (axis === null) return [];
  return joins.flatMap((join, index) => {
    const moment = Date.parse(join.at);
    if (moment < axis.first || moment > axis.first + axis.span) return [];
    const detail = join.details[metric];
    return [{ index, service: join.service, at: join.at, ...(detail ? { detail } : {}) }];
  });
}

// An application's curve grows when a service joins it: that step is an arrival, not a progress.
export function pointTipOf(entries: readonly ChartEntry[], index: number, joins: readonly ShownJoin[], metric: string, forms: ChangeForms): PointTip {
  const entry = entries[index]!;
  const previous = index > 0 ? entries[index - 1]! : undefined;
  const joined = previous === undefined ? [] : joins.filter((join) => join.at > previous.point.at && join.at <= entry.point.at);
  const before =
    joined.length === 0 && previous !== undefined && previous.value !== entry.value ? measureChangeOf(metric, [previous.value, entry.value], forms).text : '';
  return { before, arrivals: joined.map((join) => join.tip) };
}

export function domainMetricOf(metric: string, metrics: readonly string[]): string {
  const measuredByDomains = ['cases', 'quality', 'scenarios'];
  if (measuredByDomains.includes(metric)) return metric;
  return measuredByDomains.find((candidate) => metrics.includes(candidate)) ?? 'scenarios';
}

export function domainCardsOf(points: readonly PanelPoint[], metric: string, start: number, forms: ChangeForms): DomainCard[] {
  const names = [...new Set(points.flatMap((point) => Object.keys(point.domains)))];
  const sized = names
    .map((name) => {
      const values = measureSeriesOf(points, metric, name, start).map((entry) => entry.value);
      return { name, values, moved: measureChangeOf(metric, values, forms), size: values.length < 2 ? 0 : Math.abs(values[values.length - 1]! - values[0]!) };
    })
    .filter((card) => card.values.length > 0);
  sized.sort((left, right) => right.size - left.size || (left.name < right.name ? -1 : 1));
  return sized.map(({ name, values, moved }) => ({ name, values, moved }));
}

export function rangeBoundsOf(points: readonly PanelPoint[], range: { readonly from: string; readonly to: string } | null): RangeBounds | null {
  if (points.length < 2) return null;
  if (range !== null) {
    const inside = points.filter((point) => point.at >= range.from && point.at <= range.to);
    if (inside.length >= 2) return { from: inside[0]!, to: inside[inside.length - 1]! };
  }
  return { from: points[0]!, to: points[points.length - 1]! };
}

export function versusBoundsOf(tracks: readonly PanelTrack[], track: string, compare: string | null): VersusBounds | null {
  if (compare === null || !tracks.some((candidate) => candidate.name === compare)) return null;
  const own = trackNamedOf(tracks, track).points;
  const other = trackNamedOf(tracks, compare).points;
  if (own.length === 0 || other.length === 0) return null;
  return { from: { track: compare, point: other[other.length - 1]! }, to: { track, point: own[own.length - 1]! } };
}

export function changesReadingOf(chosen: 'time' | 'versus', overTime: RangeBounds | null, versus: VersusBounds | null): 'time' | 'versus' {
  if (chosen === 'versus' && versus !== null) return 'versus';
  return overTime === null ? 'versus' : 'time';
}


export function historyPanelScreenOf(data: HistoryData, state: HistoryState, context: HistoryContext): HistoryScreen {
  const shownTrack = trackNamedOf(data.tracks, state.track);
  const start = periodStartOf(shownTrack, context.periods[state.period]);
  const inPeriod = pointsInPeriodOf(shownTrack.points, start);
  const overTime = rangeBoundsOf(inPeriod, state.range);
  const lines = chartLinesOf(data.tracks, { track: state.track, compare: state.compare, metric: state.metric, domain: state.domain }, start);
  const drawing = historyDrawingOf(drawnLinesOf(lines, state.hidden), overTime, data, state, context);
  return {
    summary: historySummaryOf(inPeriod, state, context),
    period: state.period,
    track: state.track,
    metrics: historyMetricTilesOf(shownTrack.points, start, data, state, context),
    chart: { legend: legendOf(lines, state.hidden), domain: state.domain, drawing },
    joins: historyJoinLinesOf(data.joins || [], drawing, state, context),
    changes: historyChangesOf(overTime, versusBoundsOf(data.tracks, state.track, state.compare), state, context),
    domains: historyDomainsOf(shownTrack.points, start, data, state, context),
  };
}

function historySummaryOf(inPeriod: readonly PanelPoint[], state: HistoryState, context: HistoryContext): string {
  const counted = periodSummaryOf(inPeriod);
  return (counted.count === 1 ? context.words.summary.one : context.words.summary.other)
    .replace('{count}', String(counted.count))
    .replace('{track}', state.track)
    .replace('{date}', counted.since === null ? '' : context.dateOf(counted.since));
}

function historyMetricTilesOf(
  points: readonly PanelPoint[],
  start: number,
  data: HistoryData,
  state: HistoryState,
  context: HistoryContext,
): HistoryMetricTile[] {
  return data.metrics.map((metric) => {
    const entries = measureSeriesOf(points, metric, null, start);
    const told = data.changes && state.domain === null ? data.changes[state.period][metric] : undefined;
    const movement = tileChangeOf(metric, entries, told, context.words.changes);
    const last = entries.length ? entries[entries.length - 1] : undefined;
    const counts = last === undefined ? '' : ratioTextOf(last.point, metric, state.domain);
    return {
      metric,
      label: context.words.metrics[metric]!,
      value: last === undefined ? '\u2014' : saidMeasureOf(metric, last.value, context.words.changes.locale),
      counts: counts ? counts : null,
      change: movement.text,
      down: movement.down,
      on: metric === state.metric,
    };
  });
}

function historyDrawingOf(
  drawn: readonly ChartLine[],
  overTime: RangeBounds | null,
  data: HistoryData,
  state: HistoryState,
  context: HistoryContext,
): HistoryDrawing | null {
  const axis = timeAxisOf(drawn);
  if (axis === null) return null;
  return {
    lines: drawn,
    dense: isDenseChart(drawn),
    scale: axisScaleOf(
      drawn.flatMap((line) => line.entries.map((entry) => entry.value)),
      state.metric,
      context.words.changes.locale,
    ),
    axis,
    ticks: axis.ticks.map((at) => ({ at, date: context.dateOf(at) })),
    releases: releasesWithinOf(data.releases, axis),
    joinMarks: joinMarksWithinOf(data.joins || [], axis).map((mark) => ({
      index: mark.index,
      number: String(mark.index + 1),
      service: mark.join.service,
      at: mark.join.at,
    })),
    selection: overTime !== null && state.range !== null ? { from: overTime.from.at, to: overTime.to.at } : null,
  };
}

function historyJoinLinesOf(
  joins: readonly ShownJoin[],
  drawing: HistoryDrawing | null,
  state: HistoryState,
  context: HistoryContext,
): HistoryJoinLine[] {
  return joinListOf(joins, drawing === null ? null : drawing.axis, state.metric).map((entry) => ({
    index: entry.index,
    number: String(entry.index + 1),
    service: entry.service,
    date: context.dateOf(entry.at),
    detail: entry.detail ? entry.detail : null,
  }));
}

function historyChangesOf(
  overTime: RangeBounds | null,
  versus: VersusBounds | null,
  state: HistoryState,
  context: HistoryContext,
): HistoryChanges | null {
  if (!context.changesServed) return null;
  const words = context.words;
  const against = versus === null || state.compare === null ? null : words.against.replace('{track}', state.compare);
  const reading = changesReadingOf(state.changes, overTime, versus);
  if (reading === 'versus' && versus !== null) {
    const request = { from: { track: versus.from.track, at: versus.from.point.at }, to: { track: versus.to.track, at: versus.to.point.at } };
    const range = words.versusRange
      .replace('{track}', request.to.track)
      .replace('{to}', context.dateOf(request.to.at))
      .replace('{other}', request.from.track)
      .replace('{from}', context.dateOf(request.from.at));
    return { versus: against, reading, range, request };
  }
  if (overTime === null) return null;
  const request = { from: { track: state.track, at: overTime.from.at }, to: { track: state.track, at: overTime.to.at } };
  const range =
    words.range.replace('{from}', context.dateOf(request.from.at)).replace('{to}', context.dateOf(request.to.at)).replace('{track}', state.track) +
    ' \u00b7 ' +
    words.dragHint;
  return { versus: against, reading: 'time', range, request };
}

function historyDomainsOf(
  points: readonly PanelPoint[],
  start: number,
  data: HistoryData,
  state: HistoryState,
  context: HistoryContext,
): HistoryDomains {
  const metric = domainMetricOf(state.metric, data.metrics);
  const cards = domainCardsOf(points, metric, start, context.words.changes).map((card) => ({
    name: card.name,
    value: saidMeasureOf(metric, card.values[card.values.length - 1]!, context.words.changes.locale),
    change: card.moved.text,
    down: card.moved.down,
    values: card.values,
    on: card.name === state.domain,
  }));
  return { metric, by: context.words.domainsBy.replace('{metric}', context.words.metrics[metric]!), shown: cards.length >= 2, cards };
}

export function historyTipOf(line: ChartLine, index: number, data: HistoryData, state: HistoryState, context: HistoryContext): HistoryTip {
  const words = context.words;
  const entry = line.entries[index]!;
  const point = entry.point;
  const said = pointTipOf(line.entries, index, data.joins || [], state.metric, words.changes);
  const counts = ratioTextOf(point, state.metric, state.domain);
  return {
    date: context.dateOf(point.at),
    branch: point.branch || line.name,
    measure: words.metrics[state.metric]!,
    value: saidMeasureOf(state.metric, entry.value, context.words.changes.locale),
    counts: counts ? counts : null,
    previous: said.before ? words.previous.replace('{change}', said.before) : null,
    arrivals: said.arrivals,
    commit: point.commit ? point.commit.slice(0, 7) : null,
    subject: point.commit ? point.subject || '' : null,
  };
}

export function historyChangeListOf(items: readonly HistoryChangeItem[], words: HistoryPanelText): HistoryChangeList {
  if (items.length === 0) return { quiet: words.unchanged, items: [] };
  return {
    quiet: null,
    items: items.map((item) => ({ figure: item.figure, down: Boolean(item.down), text: item.detail || item.title, note: item.detail ? item.title : null })),
  };
}
