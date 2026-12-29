import COMPOSER_SCRIPT from 'virtual:ide-views-script/composer';
import { escapeHtml } from './escape-html';
import { loadingIndicator } from './loading-html';
import type { ComposerTexts } from './messages/composer-messages';
import { pageDocument } from './page-document';
import type { PageHost } from './page-host';
import BASE_SHEET from './styles/base.css';
import BOX_SHEET from './styles/box.css';
import COMPOSER_EDITING_SHEET from './styles/composer-editing.css';
import COMPOSER_FRAME_SHEET from './styles/composer-frame.css';
import COMPOSER_SHEET from './styles/composer.css';
import LOADING_SHEET from './styles/loading.css';
import OBSERVED_SHEET from './styles/observed.css';
import USE_CASE_MODAL_SHEET from './styles/use-case-modal.css';
import WALK_SHEET from './styles/walk.css';
import { WALK_FOOTER, WALK_QUESTION, WALK_TRAIL } from './walk-markup';

export function composerPage(host: PageHost, texts: ComposerTexts): string {
  return pageDocument(host, { sheets: COMPOSER_SHEETS, icons: true, texts, script: COMPOSER_SCRIPT, body: composerBody(texts) });
}

function composerBody(texts: ComposerTexts): string {
  return `<header><h1 id="title"></h1><p>${escapeHtml(texts.lead)}</p></header>
<main class="box" id="box">${loadingIndicator(texts.loading)}</main>
<section class="observed" id="observed" hidden></section>
<div class="modal" id="use-case-modal" role="dialog" aria-modal="true" aria-labelledby="use-case-question" hidden></div>
<section class="band" id="band" hidden>
${WALK_TRAIL}
<div class="band-body">
${WALK_QUESTION}
</div>
${WALK_FOOTER}
</section>
<section class="input">
  <div class="input-main">
  <button type="button" class="fold" id="fold-scenario" aria-expanded="true"><i class="codicon codicon-chevron-down"></i>${escapeHtml(texts.scenario)}</button>
  <div class="editor"><div class="gutter" id="gutter" aria-hidden="true"></div><textarea id="scenario" wrap="off" spellcheck="false"></textarea></div>
  <div class="write"><button type="button" class="action primary" id="write"></button></div>
  </div>
  <aside class="tasks" id="tasks" hidden><h3>${escapeHtml(texts.leftToWrite)}</h3><div id="task-list"></div></aside>
</section>`;
}

const COMPOSER_SHEETS = [BASE_SHEET, COMPOSER_FRAME_SHEET, LOADING_SHEET, BOX_SHEET, COMPOSER_SHEET, WALK_SHEET, OBSERVED_SHEET, USE_CASE_MODAL_SHEET, COMPOSER_EDITING_SHEET];
