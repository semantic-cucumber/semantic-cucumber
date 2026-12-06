import {
  applicationChangeOf,
  type ChangedMeasure,
} from "./application-changes";
import {
  applicationLineOf,
  serviceLinesOf,
  type ServiceLine,
} from "./application-trends";
import {
  METRICS,
  PANEL_PERIODS,
  ratiosOf,
  type HistoryPanel,
  type MetricKey,
  type PanelPeriod,
  type PanelPoint,
} from "./history-panel";
import type { Ratio, SnapshotMeasures } from "./project-snapshot";
import { percentOf } from '../../../model/judgements/project/coverage/percent';

/**
 * An application's History panel: one curve, its services summed, and where each joined it. It has no run measures
 * (green, duration), which do not add up across services, no domains and no commits: those are each service's.
 */
export function applicationPanelOf(
  application: string,
  services: readonly ServiceLine[],
): HistoryPanel | undefined {
  const line = applicationLineOf(services);
  if (line.points.length < 2) return undefined;
  const points = line.points.map((point) =>
    panelPointOf(point.at, point.measures),
  );
  const metrics = METRICS.filter((metric) =>
    points.some((point) => point.values[metric] !== undefined),
  );
  const changes = changesOf(
    serviceLinesOf(services),
    line.points.at(-1)!.at,
    metrics,
  );
  return {
    tracks: [{ name: application, points }],
    metrics,
    releases: [],
    joins: line.joins,
    changes,
  };
}

const DAY = 24 * 60 * 60 * 1000;
const CHANGED_MEASURES: readonly MetricKey[] = [
  "scenarios",
  "cases",
  "routes",
  "quality",
];

function isChangedMeasure(metric: MetricKey): metric is ChangedMeasure {
  return CHANGED_MEASURES.includes(metric);
}

function changesOf(
  lines: ReturnType<typeof serviceLinesOf>,
  last: string,
  metrics: readonly MetricKey[],
): Record<PanelPeriod, Partial<Record<MetricKey, number>>> {
  const periodOf = (
    days: number | null,
  ): Partial<Record<MetricKey, number>> => {
    const start =
      days === null
        ? ""
        : new Date(Date.parse(last) - days * DAY).toISOString();
    return Object.fromEntries(
      metrics.filter(isChangedMeasure).flatMap((metric) => {
        const moved = applicationChangeOf(lines, start, metric);
        return moved === undefined ? [] : [[metric, moved]];
      }),
    );
  };
  return {
    month: periodOf(PANEL_PERIODS.month),
    quarter: periodOf(PANEL_PERIODS.quarter),
    all: periodOf(PANEL_PERIODS.all),
  };
}

function panelPointOf(at: string, measures: SnapshotMeasures): PanelPoint {
  const values: Partial<Record<MetricKey, number>> = {
    scenarios: measures.scenarios,
  };
  const cases = ratioPercentOf(measures.cases);
  const routes = ratioPercentOf(measures.routes);
  if (cases !== undefined) values.cases = cases;
  if (routes !== undefined) values.routes = routes;
  values.quality = measures.semanticPercent;
  const ratios = ratiosOf(measures);
  return {
    at,
    commit: null,
    branch: null,
    values,
    ...(ratios !== undefined ? { ratios } : {}),
    domains: {},
  };
}

function ratioPercentOf(ratio: Ratio | undefined): number | undefined {
  return ratio === undefined || ratio.total === 0
    ? undefined
    : percentOf(ratio.covered, ratio.total);
}
