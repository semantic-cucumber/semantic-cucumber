import { CATALOGS } from '../../../i18n/catalogs';
import type { Locale } from '../../../i18n/locale';
import { createTranslator } from '../../../i18n/translate';
import type { ProjectChoice } from '../../../workspace/registry/applications/project-choices';
import type { ServerMoves } from '../../../workspace/history/trends/project-moves';
import type { GroupingHint } from '../../../model/judgements/application/application-exchanges';
import { FRAME_STYLE, frameBar } from '../shared/frame/frame-bar';
import { spokenDay, spokenRunMoment } from '../../ui/text/run-moment';
import { serverHomeViewOf } from './server-home-view';
import { renderScreenOrNothing } from '../../shell/start/render-screen';
import { pageContextOf, type Translate as PageTranslate } from '../../shell/start/page-context';
import { HOME_PAGE_STYLE } from '../shared/frame/home-page-style';
import { ServerHomeScreen } from './ServerHomeScreen';
import { projectRail } from '../shared/rail/project-rail';
import { servedPageDocumentOf } from '../shared/frame/ServedPageDocument';
import serverHomeStyle from './server-home.css';

/**
 * The server's home: the projects in the rail and, on the desk, what moves among them — what rose, what
 * needs a look — so that the page says where to go before any project is chosen.
 */
export function renderServerHome(
  projects: readonly ProjectChoice[],
  locale: Locale,
  moves?: ServerMoves<ProjectChoice>,
  now: Date = new Date(),
  hint?: GroupingHint,
): string {
  const translate = createTranslator(CATALOGS[locale], locale);
  const view = serverHomeViewOf(projects, moves, now, { moment: (at) => spokenRunMoment(at, now, locale), day: (at) => spokenDay(at.toISOString(), locale) });
  const context = pageContextOf(locale, translate as PageTranslate);
  return servedPageDocumentOf({
    locale,
    title: 'Semantic Cucumber',
    style: `${HOME_PAGE_STYLE}${FRAME_STYLE}${SERVER_HOME_STYLE}`,
    rail: projectRail(projects, translate, locale, hint === undefined ? {} : { hint }),
    frameBar: frameBar(),
    desk: { screen: 'serverHome', class: 'desk', written: renderScreenOrNothing(ServerHomeScreen, view, context) },
  });
}

const SERVER_HOME_STYLE: string = serverHomeStyle;
