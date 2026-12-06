import type { MessageKey } from '../../../../i18n/catalogs';
import type { Locale } from '../../../../i18n/locale';
import type { HomeTrends } from '../../../../workspace/history/trends/home-trends';
import { catalogText, type CatalogText } from '../../../../support/view-text';
import type { ProjectGauge } from '../../../../model/judgements/project/project-glance';
import { signed, signOf } from '../signed-change';

/** How a home says a day, « 5 October »: data of the page's language, not a wording of the catalog. */
export type DaySaid = (at: Date) => string;

export interface TrendMark {
  readonly index: number;
  readonly label: CatalogText;
}

export interface GlanceTrend {
  readonly values: readonly number[];
  readonly marks: readonly TrendMark[];
  readonly said: CatalogText;
  readonly down: boolean;
}

/** A gauge of a home, a project's or an application's: its measure, its bar, its recent curve. */
export interface GlanceGauge {
  readonly key: string;
  readonly label: CatalogText;
  readonly percent: number;
  readonly fraction: string | null;
  readonly tier: 'low' | 'mid' | 'high';
  readonly opensHistory: boolean;
  readonly trend: GlanceTrend | null;
}

const KEPT_IN_HISTORY: readonly ProjectGauge['key'][] = ['cases', 'routes', 'quality', 'semantic'];

const GAUGE_LABEL_KEYS: Readonly<Record<ProjectGauge['key'], MessageKey>> = {
  cases: 'home.stat.cases',
  routes: 'home.stat.routes',
  actions: 'home.stat.actions',
  rights: 'home.stat.rights',
  quality: 'home.stat.quality',
  semantic: 'home.stat.complete',
};

export function gaugeLabelOf(key: ProjectGauge['key']): CatalogText {
  return catalogText(GAUGE_LABEL_KEYS[key]);
}

/** How many scenarios the last weeks added or took away; none when none. */
export function grownOf(trends: HomeTrends | undefined, day: DaySaid): CatalogText | null {
  if (trends?.scenarios === undefined || trends.scenarios === 0) return null;
  const said = { count: Math.abs(trends.scenarios), change: signed(trends.scenarios) };
  return trends.scenariosFrom === undefined
    ? catalogText('splash.trend.scenarios', said)
    : catalogText('splash.trend.scenariosFrom', { ...said, date: day(new Date(trends.scenariosFrom)) });
}

/** A gauge's recent curve and how far it moved; none for a measure the history does not keep. */
export function glanceTrendOf(key: ProjectGauge['key'], trends: HomeTrends | undefined, locale: Locale, day: DaySaid): GlanceTrend | null {
  const trend = KEPT_IN_HISTORY.includes(key) ? trends?.gauges[key as 'cases'] : undefined;
  if (trend === undefined) return null;
  return {
    values: trend.values,
    marks: (trend.joins ?? []).map((join) => ({
      index: join.index,
      label: catalogText('splash.trend.join', {
        count: join.services.length,
        names: new Intl.ListFormat(locale, { type: 'conjunction' }).format(join.services),
      }),
    })),
    said: trendSaid(trend.change, trend.from, day),
    down: trend.change < 0,
  };
}

function trendSaid(change: number, from: string | undefined, day: DaySaid): CatalogText {
  const said = { count: Math.abs(change), points: Math.abs(change), sign: signOf(change) };
  if (from === undefined) return change === 0 ? catalogText('splash.trend.flat') : catalogText('splash.trend.change', said);
  const date = day(new Date(from));
  return change === 0 ? catalogText('splash.trend.flatFrom', { date }) : catalogText('splash.trend.changeFrom', { ...said, date });
}
