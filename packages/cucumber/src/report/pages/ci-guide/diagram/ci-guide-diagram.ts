import type { MessageKey } from '../../../../i18n/catalogs';
import type { Translate } from '../../../../i18n/translate';
import type { CiGuide } from '../../../../workspace/sharing/ci/ci-guide';
import { guideDiagramViewOf } from '../ci-guide-view';
import { GuideDiagram } from './GuideDiagram';
import { renderScreen } from '../../../shell/start/render-screen';
import { pageContextOf, type Translate as PageTranslate } from '../../../shell/start/page-context';
import guideDiagramStyle from './ci-guide-diagram.css';

/** The way the results go, written by its component; nothing without a code repository on the forge. */
export function ciGuideDiagram(guide: CiGuide, translate: Translate<MessageKey>): string {
  const view = guideDiagramViewOf(guide);
  return view === null ? '' : renderScreen(GuideDiagram, view, pageContextOf('', translate as PageTranslate));
}

export const GUIDE_DIAGRAM_STYLE: string = guideDiagramStyle;
