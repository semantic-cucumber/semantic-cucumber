import { unreadRunKey } from '../../shared/glance/unread-run';
import { failingSaid } from '../../../ui/text/failing-said';
import { coverageTier } from '../../run-report/back/home/coverage-tier';
import type { Locale } from '../../../../i18n/locale';
import type { HistoryPanel } from '../../../../workspace/history/trends/history-panel';
import type { HomeTrends } from '../../../../workspace/history/trends/home-trends';
import type { ApplicationGlance } from '../../../../model/judgements/application/application-glance';
import type { ApplicationService } from './application-home-page';
import type { ProjectGauge } from '../../../../model/judgements/project/project-glance';
import type { ProjectHomeDates } from '../../project/project-home-view';
import { gaugeLabelOf, glanceTrendOf, grownOf, type GlanceGauge } from '../../shared/glance/glance-gauge-view';
import { listed, catalogText, type ViewText, type CatalogText } from '../../../../support/view-text';
import type { ProjectMark } from '../../../ui/components/project-mark';
import { pointsShown } from '../../server-home/server-home-view';
import { signOf } from '../../shared/signed-change';
import { BOLD, type TileSentence } from '../../server-home/tile-sentence';
import { projectMark } from '../../../ui/components/project-mark';
import { projectHref } from '../../shared/page-addresses';
import { spokenDay } from '../../../ui/text/run-moment';
import { trendOfGauge } from '../../shared/history/gauge-trend';
import { branchesApart } from '../../../../model/judgements/application/service-branches';

export type Tier = 'low' | 'mid' | 'high';

/** A gauge of the application, as its home draws it. */
export interface ApplicationGaugeView {
  readonly key: ProjectGauge['key'];
  readonly label: CatalogText;
  readonly percent: number;
  readonly fraction?: string;
  readonly tier: Tier;
  readonly opens: boolean;
}

/** A service's row: its tone, its three measures, its curve, what its last run says, where it leads. */
export interface ServiceRowView {
  readonly tone: 'quiet' | 'down' | 'stale' | 'plain';
  readonly meters: readonly ({ readonly percent: number; readonly tier: Tier } | null)[];
  readonly trend?: readonly number[];
  readonly said: TileSentence;
  /** Which folder is read, when several hold the service. */
  readonly copies: CatalogText | null;
  readonly branch: CatalogText | null;
}

/** What the page gives an application's home besides its services: its curves summed, its History panel. */
export interface ApplicationHomeExtras {
  readonly trends?: HomeTrends;
  readonly history?: HistoryPanel;
}

export interface ApplicationHomeHeader {
  readonly kind: CatalogText;
  readonly name: string;
  readonly marks: readonly ProjectMark[];
  readonly history: CatalogText | null;
  readonly manage: CatalogText;
}

export interface ApplicationScenariosGauge {
  readonly label: CatalogText;
  readonly count: number;
  readonly across: CatalogText;
  readonly grown: CatalogText | null;
  readonly opensHistory: boolean;
}

export interface ApplicationServiceLine extends ServiceRowView {
  readonly name: string;
  readonly mark: ProjectMark;
  readonly href: string | null;
}

export interface ApplicationServices {
  readonly title: CatalogText;
  readonly note: CatalogText;
  readonly columns: { readonly service: CatalogText; readonly cases: CatalogText; readonly routes: CatalogText; readonly quality: CatalogText; readonly trend: CatalogText };
  readonly rows: readonly ApplicationServiceLine[];
}

/** Everything an application's home shows above its map, its shared repository and its History panel. */
export interface ApplicationHomeView {
  readonly header: ApplicationHomeHeader;
  readonly say: TileSentence;
  readonly gauges: readonly GlanceGauge[];
  readonly scenarios: ApplicationScenariosGauge;
  readonly note: ViewText;
  readonly services: ApplicationServices;
  /** Said when its services are not all read on one branch: a hole of the map may come from that gap. */
  readonly branches: ViewText | null;
}

export function applicationHomeViewOf(
  application: string,
  glance: ApplicationGlance,
  services: readonly ApplicationService[],
  extras: ApplicationHomeExtras,
  locale: Locale,
  dates: Pick<ProjectHomeDates, 'moment' | 'day'>,
): ApplicationHomeView {
  const { gauges, scenarios } = applicationGaugesOf(glance, extras.history?.metrics);
  const markOfService = (service: ApplicationService): ProjectMark => projectMark(service.project.name, service.project.path);
  return {
    header: {
      kind: catalogText('application.kind'),
      name: application,
      marks: services.map(markOfService),
      history: extras.history === undefined ? null : catalogText('splash.history.open'),
      manage: catalogText('application.manage'),
    },
    say: applicationSayOf(glance),
    gauges: gauges.map((gauge) => ({
      key: gauge.key,
      label: gaugeLabelOf(gauge.key),
      percent: gauge.percent,
      fraction: gauge.fraction ?? null,
      tier: gauge.tier,
      opensHistory: gauge.opens,
      trend: glanceTrendOf(gauge.key, extras.trends, locale, dates.day),
    })),
    scenarios: {
      label: catalogText('application.stat.scenarios'),
      count: scenarios.count,
      across: scenarios.across,
      grown: grownOf(extras.trends, dates.day),
      opensHistory: scenarios.opens,
    },
    note: gaugesNoteOf(glance, extras.trends, locale),
    services: {
      title: catalogText('application.services.title'),
      note: catalogText('application.services.note'),
      columns: {
        service: catalogText('application.col.service'),
        cases: catalogText('home.stat.cases'),
        routes: catalogText('home.stat.routes'),
        quality: catalogText('home.stat.quality'),
        trend: catalogText('application.col.trend'),
      },
      rows: services.map((service) => ({
        name: service.project.name,
        mark: markOfService(service),
        href: projectHref(service.project) ?? null,
        ...serviceRowOf(service, locale, dates.moment),
      })),
    },
    branches: branchesNoticeOf(services),
  };
}

/** Its size, then what fails: the first thing to know of an application. */
export function applicationSayOf(glance: ApplicationGlance): TileSentence {
  const size = catalogText('application.say', { count: glance.services, scenarios: glance.scenarios });
  if (glance.failing.length === 0) return [{ text: size }];
  return [{ text: size }, { text: catalogText('application.failing', { count: glance.failing.length, names: glance.failing.join(', ') }), bold: true, spaced: true }];
}

export function applicationGaugesOf(
  glance: ApplicationGlance,
  historyMetrics: readonly string[] | undefined,
): { readonly gauges: readonly ApplicationGaugeView[]; readonly scenarios: { readonly count: number; readonly across: CatalogText; readonly opens: boolean } } {
  const opens = (metric: string): boolean => historyMetrics?.some((shownMetric) => shownMetric === metric) === true;
  return {
    gauges: glance.gauges.map((gauge) => ({
      key: gauge.key,
      label: gaugeLabelOf(gauge.key),
      percent: gauge.percent,
      ...(gauge.covered === undefined || gauge.total === undefined ? {} : { fraction: `${gauge.covered}/${gauge.total}` }),
      tier: coverageTier(gauge.percent),
      opens: opens(gauge.key),
    })),
    scenarios: { count: glance.scenarios, across: catalogText('application.stat.across', { count: glance.services }), opens: opens('scenarios') },
  };
}

/** How the gauges add up; their curves, only where some are drawn, and the services that joined them lately. */
export function gaugesNoteOf(glance: ApplicationGlance, trends: HomeTrends | undefined, locale: Locale): ViewText {
  const drawn = glance.gauges.some((gauge) => trendOfGauge(trends, gauge.key) !== undefined);
  if (!drawn) return catalogText('application.gaugesNote');
  const joins = (trends?.joins ?? []).map((join) => ({ name: join.service, date: spokenDay(join.at, locale) }));
  const joined =
    joins.length === 0
      ? []
      : joins.length === 1
        ? [catalogText('application.curvesJoin', joins[0]!)]
        : [catalogText('application.curvesJoins', { list: listed(joins.map((join) => catalogText('application.curvesJoinedOn', join)), 'and') })];
  return listed([catalogText('application.gaugesNote'), catalogText('application.curvesNote'), ...joined], 'sentences');
}

export function serviceRowOf(service: ApplicationService, locale: Locale, momentOf: (at: Date) => string): ServiceRowView {
  const { glance, move } = service;
  const tone = move === undefined ? 'quiet' : move.kind === 'failing' || move.kind === 'fall' ? 'down' : move.kind === 'stale' ? 'stale' : 'plain';
  const meters = METERED.map((key) => {
    const gauge = glance?.gauges.find((candidate) => candidate.key === key);
    if (gauge === undefined) return null;
    return { percent: gauge.percent, tier: coverageTier(gauge.percent) };
  });
  return {
    tone,
    meters,
    ...(service.trend !== undefined && service.trend.length > 1 ? { trend: service.trend } : {}),
    said: saidOf(service, locale, momentOf),
    copies: copiesOf(service),
    branch: service.branch === undefined ? null : catalogText('application.service.branch', { branch: service.branch }),
  };
}

function branchesNoticeOf(services: readonly ApplicationService[]): ViewText | null {
  const apart = branchesApart(services.map(({ project, branch }) => ({ name: project.name, ...(branch !== undefined ? { branch } : {}) })));
  if (apart === undefined) return null;
  const groups = apart.map(({ branch, services: names }) => catalogText('application.branches.group', { names: listed(names, 'and'), branch }));
  return catalogText('application.branches.apart', { groups: listed(groups, 'comma') });
}

function copiesOf({ project, setAside }: ApplicationService): CatalogText | null {
  if (setAside === undefined) return null;
  return catalogText('application.service.copies', { count: setAside.length + 1, read: project.path, others: setAside.join(', ') });
}

const METERED: readonly ProjectGauge['key'][] = ['cases', 'routes', 'quality'];

/** What the service's last run says, its point in bold when it asks for a look. */
function saidOf(service: ApplicationService, locale: Locale, momentOf: (at: Date) => string): TileSentence {
  const { move } = service;
  const run = service.glance?.run;
  if (run === undefined) return [{ text: catalogText(service.unread === undefined ? 'application.service.noRun' : unreadRunKey(service.unread)) }];
  if (move?.kind === 'failing') {
    return [
      { text: failingSaid(move.failingByStatus), bold: true },
      { text: catalogText('application.service.failedTail', { total: move.total, date: momentOf(move.at) }), spaced: true },
    ];
  }
  const green = catalogText('application.service.green', { passed: run.passed, total: run.total, date: momentOf(run.at) });
  if (move?.kind === 'fall') {
    const figure = catalogText('server.move.pointsFigure', { count: Math.abs(move.change), points: Math.abs(move.change), sign: signOf(move.change) });
    return { around: catalogText('application.service.fallThenGreen', { fall: pointsShown(move, BOLD, (from) => spokenDay(from, locale)), green }), bold: figure };
  }
  if (move?.kind === 'stale') {
    const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(move.at);
    const failed = move.total - move.passed;
    return [
      { text: catalogText('server.move.stale', { date }), bold: true },
      { text: failed === 0 ? catalogText('server.move.staleGreen') : catalogText('server.move.staleFailed', { count: failed }), spaced: true },
    ];
  }
  // A rise shows in the row's curve; the line says the run.
  return [{ text: green }];
}
