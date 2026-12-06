import type { MessageKey, Translate } from '../../../../../src/i18n';
import type { CiGuide } from '../../../../../src/workspace/sharing/ci/ci-guide';
import { GuideSteps } from '../../../../../src/report/pages/ci-guide/steps/GuideSteps';
import { guideStepsViewOf, type GuideStepView } from '../../../../../src/report/pages/ci-guide/ci-guide-view';
import { renderScreen } from '../../../../../src/report/shell/start/render-screen';
import { pageContextOf, type Translate as PageTranslate } from '../../../../../src/report/shell/start/page-context';

/** The guide's steps as the page writes them, from their view. */
export function stepsHtmlOf(steps: readonly GuideStepView[], translate: Translate<MessageKey>): string {
  return renderScreen(GuideSteps, steps, pageContextOf('', translate as PageTranslate));
}

/** The guide's steps as the page writes them, from the guide. */
export function ciGuideView(guide: CiGuide, translate: Translate<MessageKey>): string {
  return stepsHtmlOf(guideStepsViewOf(guide), translate);
}
