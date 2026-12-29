import SETTINGS_SCRIPT from 'virtual:ide-views-script/settings';
import { escapeHtml } from './escape-html';
import type { SettingsTexts } from './messages/settings-messages';
import { pageDocument } from './page-document';
import type { PageHost } from './page-host';
import BASE_SHEET from './styles/base.css';
import SETTINGS_SHEET from './styles/settings.css';

export function settingsPage(host: PageHost, texts: SettingsTexts): string {
  return pageDocument(host, {
    sheets: [BASE_SHEET, SETTINGS_SHEET],
    icons: true,
    texts,
    script: SETTINGS_SCRIPT,
    body: `<h1>${escapeHtml(texts.title)}</h1>
<p class="lead">${escapeHtml(texts.lead)}</p>
<div class="target"><span>${escapeHtml(texts.saveFor)}</span><div class="segmented" id="target"></div></div>
<h2>${escapeHtml(texts.density)}</h2>
<div class="presets" id="presets"></div>
<p class="custom" id="custom"></p>
<div id="sections"></div>
<h2>${escapeHtml(texts.project)}</h2>
<div id="project"></div>`,
  });
}
