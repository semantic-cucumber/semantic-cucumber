import type { ChecksStep, CheckItem } from '@semantic-cucumber/cucumber/lsp-protocol';

import { element } from '../dom-element';
import { answer, type WalkSession } from './walk-session';

function checkRow(item: CheckItem, index: number, box: HTMLInputElement): HTMLElement {
  return element(
    'label',
    { class: 'check-row', for: 'check-' + index },
    box,
    element('span', { class: 'check-label' }, item.label),
    item.detail ? element('span', { class: 'check-detail' }, item.detail) : element('span', {}),
    item.note ? element('span', { class: 'check-note' }, item.note) : undefined,
  );
}

export function drawChecks(session: WalkSession, step: ChecksStep): void {
  const boxes = step.items.map((item, index) => {
    const box = element('input', { type: 'checkbox', id: 'check-' + index });
    box.checked = item.checked;
    return box;
  });
  const list = element('div', { class: 'checks', role: 'group', 'aria-label': step.label }, ...step.items.map((item, index) => checkRow(item, index, boxes[index]!)));
  const answerTicked = () => answer(session, JSON.stringify(step.items.filter((_item, index) => boxes[index]!.checked).map((item) => item.id)));
  list.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    answerTicked();
  });
  session.elements.next.onclick = answerTicked;
  session.elements.card.append(list);
  boxes[0]?.focus();
}
