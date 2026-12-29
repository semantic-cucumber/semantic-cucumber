import { escapeHtml } from './escape-html';
import { pageDocument } from './page-document';
import type { PageHost } from './page-host';
import LOADING_PAGE_SHEET from './styles/loading-page.css';
import LOADING_SHEET from './styles/loading.css';

export function loadingIndicator(label: string): string {
  return `<div class="loading" role="status"><span class="spinner"></span>${escapeHtml(label)}</div>`;
}

export function loadingPage(host: PageHost, label: string): string {
  return pageDocument(host, { sheets: [LOADING_PAGE_SHEET, LOADING_SHEET], body: loadingIndicator(label) });
}
