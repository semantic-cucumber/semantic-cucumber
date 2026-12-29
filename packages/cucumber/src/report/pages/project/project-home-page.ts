import { CATALOGS } from '../../../i18n/catalogs';
import { DEFAULT_LOCALE, type Locale } from '../../../i18n/locale';
import { createTranslator } from '../../../i18n/translate';
import { forgettableIdOf, projectRail, railProjects } from '../shared/rail/project-rail';
import type { ProjectGlance, UnreadModel } from '../../../model/judgements/project/project-glance';
import { projectHomeViewOf } from './project-home-view';
import type { ProjectHistoryView } from '../../../workspace/history/trends/project-history-view';
import { historyDataOf, historyScreenViewOf } from '../shared/history/history-screen-view';
import PROJECT_FORGET_STYLE from './header/project-forget.css';
import { FRAME_STYLE, frameBar, projectTitle } from '../shared/frame/frame-bar';
import { HOME_PAGE_STYLE } from '../shared/frame/home-page-style';
import { spokenAgo, spokenDay, spokenMoment, spokenRunMoment } from '../../ui/text/run-moment';
import type { GroupingHint } from '../../../model/judgements/application/application-exchanges';
import { HUB_STYLE, type HubPanel } from '../shared/hub/hub-offer';
import { hubPanelViewOf } from '../shared/hub/hub-view';
import type { ProjectChoice } from '../../../workspace/registry/applications/project-choices';
import { pageContextOf, type Translate as PageTranslate } from '../../shell/start/page-context';
import { renderScreenOrNothing } from '../../shell/start/render-screen';
import { ProjectHomeScreen } from './ProjectHomeScreen';
import { servedPageDocumentOf } from '../shared/frame/ServedPageDocument';
import { projectPageFactsOf, type ProjectPageView } from './project-page-view';
import type { ProjectBranchRuns } from '../../../workspace/history/branches/branch-run-glimpses';

/** Where the home page of one project leads: its views, its run button, itself (all under the project's path). */
export interface ProjectHomeAddresses {
  readonly home: string;
  readonly analyse: string;
  readonly execution: string;
  readonly run: string;
  readonly runStream: string;
  /** Where the page opens a log a failed run named, the log's name appended; without it, the log is only named. */
  readonly runLog?: string;
  /** Where the page asks the run going on to stop. */
  readonly stop: string;
  /** Where the report of a partial run played since the last complete one opens. */
  readonly partial?: string;
  /** Served, where the History panel asks what changed between two points; without it, the panel does not tell. */
  readonly historyChanges?: string;
  /** Served, where the page starts the rebuilding of the project's past and follows it. */
  readonly backfill?: string;
}

const ROOT_ADDRESSES: ProjectHomeAddresses = { home: '/', analyse: '/analyse', execution: '/execution', run: '/run', runStream: '/run-stream', stop: '/stop' };

/** The addresses of the home page of the project served at `/projects/<id>/`. */
export function projectAddresses(id: string): ProjectHomeAddresses {
  const base = `/projects/${encodeURIComponent(id)}/`;
  return { home: `${base}home`, analyse: `${base}analyse`, execution: `${base}execution`, partial: `${base}partial`, run: `${base}run`, runStream: `${base}run-stream`, stop: `${base}stop` };
}

/** What a project's home page shows. */
export interface ProjectHomePage {
  readonly hasRun: boolean;
  readonly project?: string;
  readonly projectPath?: string;
  /** Served, the page can start a run; a page written to a file cannot. */
  readonly canRun?: boolean;
  readonly locale?: Locale;
  /** The user's projects of the registry, this one marked current: the rail lists them, in a stable order. */
  readonly projects?: readonly ProjectChoice[];
  /** Projects this one exchanges events with while no application holds them all: the rail offers to group them. */
  readonly hint?: GroupingHint;
  /** A project of no application: its own shared repository, offered under its title. */
  readonly hub?: HubPanel;
  readonly addresses?: ProjectHomeAddresses;
  /** The last run and the gauges, as the run froze them; none before a first run. */
  readonly glance?: ProjectGlance;
  /** The last run kept is one this version cannot read. */
  readonly unread?: UnreadModel;
  /**
   * A run that played part of the suite: played since the complete run the glance reads, or `alone` when no complete
   * run was ever made, the glance then reading it.
   */
  readonly partialRun?: PartialRunGlimpse;
  /** The run each branch keeps, stack by stack: the section that opens their reports; none when no branch keeps one. */
  readonly branchRuns?: ProjectBranchRuns | undefined;
  /** The project's history: its gauges' recent moves, and the panel its History button opens; none without one. */
  readonly history?: ProjectHistoryView;
  /** A run of this project is going on: the page opens on it, as left, rather than on the tiles. */
  readonly running?: boolean;
  /** The project's command that tears its environment down, offered after a stop forced before it could run. */
  readonly environmentDown?: string;
}

export interface PartialRunGlimpse {
  readonly played: number;
  readonly total: number;
  /** Cucumber stopped the run before some scenarios: how many it started. */
  readonly interrupted?: { readonly started: number; readonly total: number };
  readonly at: Date;
  readonly alone: boolean;
}

export function renderProjectHome(page: ProjectHomePage): string {
  const { project, projectPath, locale = DEFAULT_LOCALE, projects = [], hint, hub, addresses = ROOT_ADDRESSES, history, running: runningAtLoad = false } = page;
  const translate = createTranslator(CATALOGS[locale], locale);
  const now = new Date();
  const panel = history?.panel;
  const railed = railProjects(projects, project, projectPath);
  const current = railed.find((choice) => choice.current);
  const context = pageContextOf(locale, translate as PageTranslate);
  const view: ProjectPageView = {
    home: projectHomeViewOf(page, locale, {
      moment: (at) => spokenRunMoment(at, now, locale),
      day: (at) => spokenDay(at.toISOString(), locale),
      ago: (at) => spokenAgo(at, now, locale),
      exact: (at) => spokenMoment(at, locale),
      now,
    }),
    history: panel === undefined || project === undefined ? null : historyScreenViewOf(panel, project, historyDataOf(panel), addresses.historyChanges),
    hub: hub === undefined ? null : hubPanelViewOf(hub, false, (at) => spokenRunMoment(at, now, locale)),
    page: projectPageFactsOf(addresses, forgettableIdOf(railed), runningAtLoad),
  };

  return servedPageDocumentOf({
    locale,
    title: project ? `Semantic Cucumber — ${project}` : 'Semantic Cucumber',
    style: `${HOME_PAGE_STYLE}${FRAME_STYLE}${PROJECT_FORGET_STYLE}${hub === undefined ? '' : HUB_STYLE}`,
    rail: projectRail(railed, translate, locale, hint === undefined ? {} : { hint }),
    frameBar: frameBar(project === undefined ? undefined : projectTitle(current, project)),
    desk: { screen: 'projectHome', id: 'desk', class: 'desk', written: renderScreenOrNothing(ProjectHomeScreen, view, context) },
  });
}
