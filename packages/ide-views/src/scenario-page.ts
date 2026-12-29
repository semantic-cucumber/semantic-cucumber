import SCENARIO_SCRIPT from 'virtual:ide-views-script/scenario';
import { escapeHtml } from './escape-html';
import { pageDocument } from './page-document';
import type { PageHost } from './page-host';
import BASE_SHEET from './styles/base.css';
import BOX_SHEET from './styles/box.css';
import SCENARIO_DIALOG_SHEET from './styles/scenario-dialog.css';
import SCENARIO_SHEET from './styles/scenario.css';

export interface ScenarioPageOptions {
  readonly labels: { readonly box: string; readonly sequence: string; readonly close: string; readonly closeDetail: string };
  readonly run: string;
  readonly stale?: string;
  readonly fullReport?: string;
}

export interface ScenarioViews {
  readonly box: string;
  readonly sequence: string;
}

export function scenarioPage(host: PageHost, views: ScenarioViews, options: ScenarioPageOptions): string {
  return pageDocument(host, { sheets: [BASE_SHEET, SCENARIO_SHEET, BOX_SHEET, SCENARIO_DIALOG_SHEET], icons: true, script: SCENARIO_SCRIPT, body: scenarioBody(views, options) });
}

function scenarioBody(views: ScenarioViews, options: ScenarioPageOptions): string {
  const { labels } = options;
  const stale = options.stale === undefined ? '' : `<span class="stale"><i class="codicon codicon-warning"></i> ${escapeHtml(options.stale)}</span>`;
  const full = options.fullReport === undefined ? '' : `<a href="#" id="full">${escapeHtml(options.fullReport)} <i class="codicon codicon-link-external"></i></a>`;
  const switches = `<button type="button" data-view="box" class="on">${escapeHtml(labels.box)}</button><button type="button" data-view="sequence">${escapeHtml(labels.sequence)}</button>`;
  return `<div class="bar"><span class="switch">${switches}</span><span>${escapeHtml(options.run)}</span>${stale}<span class="push">${escapeHtml(labels.close)}</span>${full}</div>
<div id="view-box">${views.box}</div>
<div id="view-sequence" hidden>${views.sequence}</div>
<dialog id="payloads">
<header><strong id="payloads-title"></strong><button type="button" id="payloads-close" aria-label="${escapeHtml(labels.closeDetail)}"><i class="codicon codicon-close"></i></button></header>
<div id="payloads-body"></div>
</dialog>`;
}
