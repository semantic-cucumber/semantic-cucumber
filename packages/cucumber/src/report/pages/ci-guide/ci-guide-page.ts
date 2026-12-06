import { CATALOGS } from '../../../i18n/catalogs';
import type { Locale } from '../../../i18n/locale';
import { createTranslator } from '../../../i18n/translate';
import type { CiGuide } from '../../../workspace/sharing/ci/ci-guide';
import type { ProjectChoice } from '../../../workspace/registry/applications/project-choices';
import type { GroupingHint } from '../../../model/judgements/application/application-exchanges';
import { GUIDE_DIAGRAM_STYLE } from './diagram/ci-guide-diagram';
import { CiGuideScreen, type CiGuideView } from './CiGuideScreen';
import { ciGuideScreenViewOf } from './ci-guide-view';
import { renderScreenOrNothing } from '../../shell/start/render-screen';
import { pageContextOf, type Translate as PageTranslate } from '../../shell/start/page-context';
import GITLAB_MOCK_STYLE from './steps/gitlab-settings-mock.css';
import { HUB_STYLE, type HubPanel } from '../shared/hub/hub-offer';
import { hubPanelViewOf } from '../shared/hub/hub-view';
import { spokenRunMoment } from '../../ui/text/run-moment';
import { HOME_PAGE_STYLE } from '../shared/frame/home-page-style';
import { projectRail } from '../shared/rail/project-rail';
import { servedPageDocumentOf } from '../shared/frame/ServedPageDocument';
import guidePageStyle from './ci-guide-page.css';

/** What the guide's page shows: whose repository, its steps — none off GitLab and GitHub —, and the page it came from. */
export interface CiGuidePage {
  readonly hub: HubPanel;
  readonly guide?: CiGuide;
  readonly projects: readonly ProjectChoice[];
  /** The application's page, or the project's, to go back to. */
  readonly back: string;
  /** Marks the application in the rail; none for a project of none, which the rail marks itself. */
  readonly currentApplication?: string;
  readonly hint?: GroupingHint;
}

/**
 * The guide to feed the repository from the CI, as a page of its own: it is followed over hours, between
 * GitLab's settings, the editor and a pipeline to wait for — a dialog lost at the first click beside it. One screen in
 * components, drawn by Node and taken over by the page from its view.
 */
export function renderCiGuidePage(page: CiGuidePage, locale: Locale, now: Date = new Date()): string {
  const translate = createTranslator(CATALOGS[locale], locale);
  const { hub, guide } = page;
  const view: CiGuideView = {
    page: ciGuideScreenViewOf(hub.name, hub.view.url ?? '', page.back, guide),
    hub: hubPanelViewOf(hub, true, (at) => spokenRunMoment(at, now, locale)),
  };
  const context = pageContextOf(locale, translate as PageTranslate);
  return servedPageDocumentOf({
    locale,
    title: `${translate('hub.guide.title', { name: hub.name })} · Semantic Cucumber`,
    style: `${HOME_PAGE_STYLE}${HUB_STYLE}${GUIDE_PAGE_STYLE}${GUIDE_DIAGRAM_STYLE}${GITLAB_MOCK_STYLE}`,
    rail: projectRail(page.projects, translate, locale, {
      ...(page.currentApplication !== undefined ? { currentApplication: page.currentApplication } : {}),
      ...(page.hint !== undefined ? { hint: page.hint } : {}),
    }),
    desk: { screen: 'ciGuide', class: 'desk guide-desk', written: renderScreenOrNothing(CiGuideScreen, view, context), view },
  });
}

const GUIDE_PAGE_STYLE: string = guidePageStyle;
