import { unreadRunKey } from '../shared/glance/unread-run';
import { failingSaid } from '../../ui/text/failing-said';
import { coverageTier } from '../run-report/back/home/coverage-tier';
import type { Locale } from '../../../i18n/locale';
import { isStoredProjectPath } from '../../../workspace/registry/identity/project-identity';
import { spokenDuration, type ProjectGlance } from '../../../model/judgements/project/project-glance';
import { projectMark, type ProjectMark } from '../../ui/components/project-mark';
import type { ProjectHomePage } from './project-home-page';
import { forgettableIdOf, railProjects } from '../shared/rail/project-rail';
import { catalogText, type CatalogText } from '../../../support/view-text';
import { gaugeLabelOf, glanceTrendOf, grownOf, type GlanceGauge } from '../shared/glance/glance-gauge-view';
import { runsSectionOf, type BranchRunDates, type RunsSection } from './runs/branch-runs-view';

/** How the page says a moment: the day and the hour of a run, the day alone; and the page's own time. */
export interface ProjectHomeDates extends BranchRunDates {
  readonly moment: (at: Date) => string;
  readonly day: (at: Date) => string;
  readonly now: Date;
}

export interface ProjectHomeHeader {
  readonly name: string;
  readonly mark: ProjectMark;
  readonly where: string | null;
  readonly history: CatalogText | null;
  readonly forget: CatalogText | null;
}

export interface ForgetQuestion {
  readonly question: CatalogText;
  readonly yes: CatalogText;
  readonly no: CatalogText;
  readonly failed: CatalogText;
}

export interface GlancePartial {
  readonly said: CatalogText;
  readonly open: CatalogText;
  readonly href: string;
}

export type GlanceView =
  | { readonly kind: 'none'; readonly said: CatalogText }
  | {
      readonly kind: 'run';
      readonly sentence: CatalogText;
      readonly executions: CatalogText | null;
      readonly failed: CatalogText | null;
      readonly grown: CatalogText | null;
      readonly partial: GlancePartial | null;
      readonly gauges: readonly GlanceGauge[];
    };

export interface BackfillOffer {
  readonly said: CatalogText;
  readonly how: CatalogText;
  readonly button: CatalogText;
}

export interface ReportTile {
  readonly kind: 'execution' | 'analysis';
  readonly title: CatalogText;
  readonly run: CatalogText | null;
  readonly blurb: CatalogText;
  readonly go: CatalogText;
  readonly href: string;
}

export interface RunTile {
  readonly title: CatalogText;
  readonly blurb: CatalogText;
  readonly go: CatalogText;
}

export interface EnvironmentDown {
  readonly said: CatalogText;
  readonly command: string;
  readonly copy: CatalogText;
}

export interface RunViewAtLoad {
  readonly status: CatalogText;
  readonly stop: CatalogText | null;
  readonly forced: CatalogText;
  readonly down: EnvironmentDown | null;
  readonly cause: CatalogText;
  readonly action: CatalogText;
  readonly copy: CatalogText;
  readonly openLog: CatalogText | null;
  readonly consoleCopy: CatalogText;
  readonly report: CatalogText;
  readonly reportHref: string;
  readonly relaunch: CatalogText;
  readonly back: CatalogText;
}

/** What a project's home shows when it loads, its texts keys of the catalog: the page says them in its language. */
export interface ProjectHomeView {
  readonly header: ProjectHomeHeader | null;
  readonly forget: ForgetQuestion | null;
  readonly glance: GlanceView | null;
  readonly backfill: BackfillOffer | null;
  /** The one tile to a report; none where the section of the runs of each branch takes its place. */
  readonly reportTile: ReportTile | null;
  readonly runs: RunsSection | null;
  readonly runTile: RunTile | null;
  readonly runView: RunViewAtLoad;
}

const ROOT_ADDRESSES = {
  analyse: '/analyse',
  execution: '/execution',
} as const;
/** Past this, a history tells enough on its own: rebuilding its past is no longer offered. */
const SHORT_HISTORY_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
export function projectHomeViewOf(page: ProjectHomePage, locale: Locale, dates: ProjectHomeDates): ProjectHomeView {
  const forgettable = page.project !== undefined && forgettableIdOf(railProjects(page.projects ?? [], page.project, page.projectPath)) !== null;
  const runs = page.hasRun && page.branchRuns !== undefined ? runsSectionOf(page.branchRuns, dates) : null;
  return {
    header: page.project === undefined ? null : headerOf(page, page.project, forgettable),
    forget: forgettable
      ? {
          question: catalogText('project.forgetQuestion', {
            name: page.project!,
          }),
          yes: catalogText('project.forgetYes'),
          no: catalogText('project.forgetNo'),
          failed: catalogText('project.forgetFailed'),
        }
      : null,
    glance: page.project === undefined ? null : glanceOf(page, locale, dates),
    backfill: backfillOf(page, dates),
    reportTile: runs === null ? reportTileOf(page, dates) : null,
    runs,
    runTile:
      page.canRun === true
        ? {
            title: catalogText(page.hasRun ? 'splash.rerunTitle' : 'splash.runTitle'),
            blurb: catalogText('splash.runBlurb'),
            go: catalogText('splash.runGo'),
          }
        : null,
    runView: runViewOf(page),
  };
}

function headerOf(page: ProjectHomePage, name: string, forgettable: boolean): ProjectHomeHeader {
  return {
    name,
    mark: projectMark(name, page.projectPath ?? name),
    where: page.projectPath === undefined || isStoredProjectPath(page.projectPath) ? null : page.projectPath,
    history: page.history?.panel === undefined ? null : catalogText('splash.history.open'),
    forget: forgettable ? catalogText('project.forget') : null,
  };
}

function glanceOf(page: ProjectHomePage, locale: Locale, dates: ProjectHomeDates): GlanceView | null {
  if (!page.hasRun) return { kind: 'none', said: catalogText('splash.glance.none') };
  if (page.unread !== undefined) return { kind: 'none', said: catalogText(unreadRunKey(page.unread)) };
  const run = page.glance?.run;
  if (run === undefined) return null;
  const partialRun = page.partialRun;
  const sentenceKey = partialRun === undefined ? 'splash.glance.run' : !partialRun.alone ? 'splash.glance.completeRun' : partialRun.interrupted === undefined ? 'splash.glance.partialRun' : 'splash.glance.interruptedRun';
  const partialAddress = page.addresses?.partial;
  return {
    kind: 'run',
    sentence: catalogText(sentenceKey, {
      date: dates.moment(run.at),
      passed: run.passed,
      total: run.total,
      started: partialRun?.interrupted?.started ?? run.total,
      duration: spokenDuration(run.durationMs),
    }),
    executions:
      run.executions === run.total
        ? null
        : catalogText(run.variants > 0 ? 'splash.glance.executionsByWays' : 'splash.glance.executions', { count: run.executions, variants: run.variants }),
    failed: run.failingTheRun > 0 ? catalogText('splash.glance.failed', { statuses: failingSaid(run.failingByStatus) }) : null,
    grown: grownOf(page.history?.trends, dates.day),
    partial:
      partialRun === undefined || partialRun.alone || partialAddress === undefined
        ? null
        : {
            said:
              partialRun.interrupted === undefined
                ? catalogText('splash.glance.partialSince', { count: partialRun.played, played: partialRun.played, total: partialRun.total, date: dates.moment(partialRun.at) })
                : catalogText('splash.glance.interruptedSince', { count: partialRun.interrupted.started, started: partialRun.interrupted.started, total: partialRun.interrupted.total, date: dates.moment(partialRun.at) }),
            open: catalogText('splash.glance.openPartial'),
            href: partialAddress,
          },
    gauges: gaugesOf(page.glance!, page, locale, dates),
  };
}

function gaugesOf(glance: ProjectGlance, page: ProjectHomePage, locale: Locale, dates: ProjectHomeDates): GlanceGauge[] {
  const counted = glance.gauges.some((gauge) => gauge.key === 'semantic');
  const metrics: readonly string[] = page.history?.panel?.metrics ?? [];
  return glance.gauges
    .filter((gauge) => !(counted && gauge.key === 'quality'))
    .map((gauge) => {
      return {
        key: gauge.key,
        label: gaugeLabelOf(gauge.key),
        percent: gauge.percent,
        fraction: gauge.covered === undefined || gauge.total === undefined ? null : `${gauge.covered}/${gauge.total}`,
        tier: coverageTier(gauge.percent),
        opensHistory: metrics.includes(gauge.key),
        trend: glanceTrendOf(gauge.key, page.history?.trends, locale, dates.day),
      };
    });
}

function backfillOf(page: ProjectHomePage, dates: ProjectHomeDates): BackfillOffer | null {
  if (!page.hasRun || page.project === undefined || page.addresses?.backfill === undefined || page.history?.rebuilt === true) return null;
  const recorded = page.history?.recorded;
  if (recorded !== undefined && dates.now.getTime() - Date.parse(recorded.since) > SHORT_HISTORY_DAYS * DAY) return null;
  const date = recorded === undefined ? '' : dates.day(new Date(recorded.since));
  const said =
    recorded === undefined
      ? catalogText('splash.backfill.none')
      : recorded.runs === 1
        ? catalogText('splash.backfill.one', { date })
        : catalogText('splash.backfill.starts', { date });
  return {
    said,
    how: catalogText('splash.backfill.how'),
    button: catalogText('splash.backfill.button'),
  };
}

function reportTileOf(page: ProjectHomePage, dates: ProjectHomeDates): ReportTile {
  const addresses = page.addresses ?? ROOT_ADDRESSES;
  if (!page.hasRun)
    return {
      kind: 'analysis',
      title: catalogText('splash.learnTitle'),
      run: null,
      blurb: catalogText('splash.learnBlurb'),
      go: catalogText('splash.learnGo'),
      href: addresses.analyse,
    };
  const partialRun = page.partialRun;
  const run =
    partialRun?.alone === true
      ? partialRun.interrupted === undefined
        ? catalogText('splash.tile.partialRun', { count: partialRun.played, played: partialRun.played, total: partialRun.total })
        : catalogText('splash.tile.interruptedRun', { count: partialRun.interrupted.started, started: partialRun.interrupted.started, total: partialRun.interrupted.total })
      : page.glance?.run === undefined
        ? null
        : catalogText('splash.tile.completeRun', {
            date: dates.moment(page.glance.run.at),
          });
  return {
    kind: 'execution',
    title: catalogText('splash.seeExecution'),
    run,
    blurb: catalogText('splash.executionBlurb'),
    go: catalogText('splash.executionGo'),
    href: addresses.execution,
  };
}

function runViewOf(page: ProjectHomePage): RunViewAtLoad {
  return {
    status: catalogText('splash.running'),
    stop: page.canRun === true ? catalogText('splash.stop') : null,
    forced: catalogText('splash.stoppedForced'),
    down:
      page.environmentDown === undefined
        ? null
        : {
            said: catalogText('splash.stoppedForcedDown'),
            command: page.environmentDown,
            copy: catalogText('splash.copy'),
          },
    cause: catalogText('splash.failure.cause'),
    action: catalogText('splash.failure.action'),
    copy: catalogText('splash.copy'),
    openLog: page.addresses?.runLog === undefined ? null : catalogText('splash.failure.openLog'),
    consoleCopy: catalogText('splash.copy'),
    report: catalogText('splash.seeReport'),
    reportHref: (page.addresses ?? ROOT_ADDRESSES).execution,
    relaunch: catalogText('splash.relaunch'),
    back: catalogText('splash.backHome'),
  };
}
