import type { WizardFile } from '@semantic-cucumber/cucumber/lsp-protocol';

import { icon } from '../codicon';
import { element } from '../dom-element';
import type { WalkSession } from './walk-session';

function fileEntry(session: WalkSession, file: WizardFile): HTMLElement {
  const { labels } = session.state;
  const status = file.created ? labels.created : labels.modified;
  const show = () => session.post({ type: 'showFile', file, title: file.path + ' (' + status + ')' });
  return element(
    'div',
    { role: 'listitem' },
    element(
      'button',
      { type: 'button', class: 'file', title: labels.showFile, onclick: show },
      icon(file.created ? 'diff-added' : 'diff-modified'),
      element('span', { class: 'path' }, file.path),
      element('span', { class: 'status' }, status),
      element('span', { class: 'why' }, file.why),
    ),
  );
}

export function drawFiles(session: WalkSession): HTMLElement[] {
  const files = session.state.files ?? [];
  if (files.length === 0) return [];
  return [element('h3', {}, session.state.labels.files), element('div', { class: 'files', role: 'list' }, ...files.map((file) => fileEntry(session, file)))];
}
