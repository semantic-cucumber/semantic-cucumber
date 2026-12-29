import WIZARD_SCRIPT from 'virtual:ide-views-script/wizard';
import { pageDocument } from './page-document';
import type { PageHost } from './page-host';
import BASE_SHEET from './styles/base.css';
import WALK_SHEET from './styles/walk.css';
import WIZARD_SHEET from './styles/wizard.css';
import { WALK_FOOTER, WALK_QUESTION, WALK_TRAIL } from './walk-markup';

export function wizardPage(host: PageHost): string {
  return pageDocument(host, { sheets: [BASE_SHEET, WIZARD_SHEET, WALK_SHEET], icons: true, script: WIZARD_SCRIPT, body: WIZARD_BODY });
}

const WIZARD_BODY = `<h1 id="title"></h1>
<p class="subject" id="subject"></p>
${WALK_TRAIL}
${WALK_QUESTION}
${WALK_FOOTER}`;
