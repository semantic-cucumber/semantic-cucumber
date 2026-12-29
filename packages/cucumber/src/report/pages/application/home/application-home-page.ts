import { CATALOGS } from '../../../../i18n/catalogs';
import type { Locale } from '../../../../i18n/locale';
import { createTranslator } from '../../../../i18n/translate';
import type { HistoryPanel, PanelJoin } from '../../../../workspace/history/trends/history-panel';
import type { HomeTrends } from '../../../../workspace/history/trends/home-trends';
import type { ProjectMove } from '../../../../workspace/history/trends/project-moves';
import type { ProjectChoice } from '../../../../workspace/registry/applications/project-choices';
import type { GroupingHint } from '../../../../model/judgements/application/application-exchanges';
import { APPLICATION_MAP_STYLE, type ApplicationMapView } from '../map/application-map';
import { applicationGlanceOf } from '../../../../model/judgements/application/application-glance';
import { applicationHomeViewOf } from './application-home-view';
import { ApplicationHomeScreen, type ApplicationHistoryView, type ApplicationHomeScreenView } from './ApplicationHomeScreen';
import { renderScreenOrNothing } from '../../../shell/start/render-screen';
import { servedPageDocumentOf } from '../../shared/frame/ServedPageDocument';
import { EXCHANGE_STYLE } from '../map/drawing/exchange-map';
import { historySectionViewOf } from '../../shared/history/history-section-view';
import { catalogText, type ViewText } from '../../../../support/view-text';
import { HUB_STYLE, type HubPanel } from '../../shared/hub/hub-offer';
import { hubPanelViewOf } from '../../shared/hub/hub-view';
import { FRAME_STYLE, frameBar } from '../../shared/frame/frame-bar';
import { mapSectionInPage, mapSectionViewOf } from '../map/map-section-view';
import type { ProjectGlance, UnreadModel } from '../../../../model/judgements/project/project-glance';
import { spokenDay, spokenRunMoment } from '../../../ui/text/run-moment';
import { applicationHref } from '../../shared/page-addresses';
import { HOME_PAGE_STYLE } from '../../shared/frame/home-page-style';
import { projectRail } from '../../shared/rail/project-rail';
import { pageContextOf, translatorOf, type Translate as PageTranslate } from '../../../shell/start/page-context';
import applicationHomeStyle from './application-home.css';

/** A service of the application, with what its run and history tell. */
export interface ApplicationService {
  readonly project: ProjectChoice;
  readonly glance?: ProjectGlance;
  /** Set when its last run is kept and cannot be read. */
  readonly unread?: UnreadModel;
  /** What moved, as the server's home says it; none before a first run. */
  readonly move?: ProjectMove;
  /** Its migration over the last two weeks, from its history. */
  readonly trend?: readonly number[];
  /** The other folders that hold this service, which the application does not read. */
  readonly setAside?: readonly string[];
  /** The branch its run was played on, when it can be told. */
  readonly branch?: string;
}

/** What the page draws beyond the services: the map of their exchanges, the rail's hint, the application's curves. */
export interface ApplicationExtras {
  /** The map of its exchanges, with the scenarios that make them and their Boxes. */
  readonly map?: ApplicationMapView;
  readonly hint?: GroupingHint;
  /** Its services' histories summed. */
  readonly trends?: HomeTrends;
  /** Its shared repository: offered under the title, or said there once associated. */
  readonly hub?: HubPanel;
  /** Its curves in large, opened from its gauges: a project's History panel, its services summed. */
  readonly history?: HistoryPanel;
}

/**
 * An application's home: what it adds up to, then its services, the most worrying first — the order says
 * what moves, no section repeats them. The services come in the order the caller ranked them. One screen in components,
 * the desk, drawn by Node and taken over by the page from its view.
 */
export function renderApplicationHome(
  application: string,
  projects: readonly ProjectChoice[],
  services: readonly ApplicationService[],
  locale: Locale,
  now: Date = new Date(),
  { map, hint, trends, hub, history }: ApplicationExtras = {},
): string {
  const translate = createTranslator(CATALOGS[locale], locale);
  const context = pageContextOf(locale, translate as PageTranslate);
  const view = applicationHomeScreenViewOf(application, services, locale, now, { map, trends, hub, history }, translatorOf(context.translateKey, locale));
  return servedPageDocumentOf({
    locale,
    title: `${application} · Semantic Cucumber`,
    style: `${HOME_PAGE_STYLE}${FRAME_STYLE}${APPLICATION_HOME_STYLE}${EXCHANGE_STYLE}${APPLICATION_MAP_STYLE}${HUB_STYLE}`,
    rail: projectRail(projects, translate, locale, { currentApplication: application, ...(hint !== undefined ? { hint } : {}) }),
    frameBar: frameBar({ name: application, href: applicationHref(application) }),
    desk: {
      screen: 'desk',
      id: 'desk',
      class: 'desk',
      written: renderScreenOrNothing(ApplicationHomeScreen, view, context),
      view: { ...view, map: view.map === null ? null : mapSectionInPage(view.map) },
    },
  });
}

/** What the desk is drawn from: the application's home, its map, its repository and its curves, in keys of the catalog. */
function applicationHomeScreenViewOf(
  application: string,
  services: readonly ApplicationService[],
  locale: Locale,
  now: Date,
  { map, trends, hub, history }: Omit<ApplicationExtras, 'hint'>,
  translate: (text: ViewText) => string,
): ApplicationHomeScreenView {
  const glance = applicationGlanceOf(services.map((service) => ({ name: service.project.name, ...(service.glance !== undefined ? { glance: service.glance } : {}) })));
  const home = applicationHomeViewOf(application, glance, services, { ...(trends !== undefined ? { trends } : {}), ...(history !== undefined ? { history } : {}) }, locale, {
    moment: (at) => spokenRunMoment(at, now, locale),
    day: (at) => spokenDay(at.toISOString(), locale),
  });
  return {
    application,
    home,
    map: map === undefined ? null : mapSectionViewOf(map, translate),
    hub: hub === undefined ? null : hubPanelViewOf(hub, false, (at) => spokenRunMoment(at, now, locale)),
    hubPlace: hub?.view.url === undefined ? 'afterMap' : 'underTitle',
    history: history === undefined ? null : { section: historySectionViewOf(history, application), data: historyData(history), changesAddress: null },
  };
}

/** The panel as it reads it, each join labelled with what the service brought. */
function historyData(history: HistoryPanel): ApplicationHistoryView['data'] {
  const joins = (history.joins ?? []).map((join) => ({ at: join.at, service: join.service, details: joinDetails(join), tip: catalogText('splash.trend.join', { count: 1, names: join.service }) }));
  const { joins: _, ...measures } = history;
  return { ...measures, joins };
}

/** What a service brought when it joined, by the measure the panel shows. */
function joinDetails(join: PanelJoin): Record<string, ViewText> {
  const { scenarios, cases, routes, semanticPercent } = join.measures;
  return {
    scenarios: catalogText('application.history.joinScenarios', { count: scenarios }),
    quality: catalogText('application.history.joinQuality', { percent: semanticPercent }),
    ...(cases !== undefined ? { cases: catalogText('application.history.joinCases', { covered: cases.covered, total: cases.total }) } : {}),
    ...(routes !== undefined ? { routes: catalogText('application.history.joinRoutes', { covered: routes.covered, total: routes.total }) } : {}),
  };
}

const APPLICATION_HOME_STYLE: string = applicationHomeStyle;
