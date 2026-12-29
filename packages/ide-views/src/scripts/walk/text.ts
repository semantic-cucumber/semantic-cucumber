import type { TextStep } from '@semantic-cucumber/cucumber/lsp-protocol';

import { icon } from '../codicon';
import { element } from '../dom-element';
import { answer, type WalkSession } from './walk-session';

type Field = HTMLInputElement | HTMLTextAreaElement;

// Spaced from its neighbours: a chip inserts a word, never glues to the next.
function insertWord(input: Field, word: string): void {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? start;
  const before = start > 0 && !/\s/.test(input.value[start - 1]!) ? ' ' : '';
  const after = end < input.value.length && !/\s/.test(input.value[end]!) ? ' ' : '';
  input.setRangeText(before + word + after, start, end, 'end');
  input.focus();
}

function wordChips(step: TextStep, input: Field, typed: () => void): HTMLElement[] {
  return (step.chips ?? []).map((group) =>
    element(
      'div',
      { class: 'chips' },
      element('span', {}, group.label),
      ...group.chips.map((chip) =>
        element('button', { type: 'button', class: 'chip', title: chip.title, onclick: () => { insertWord(input, chip.label); typed(); } }, chip.label),
      ),
    ),
  );
}

function fieldOf(step: TextStep): Field {
  const shared = { spellcheck: 'false', placeholder: step.placeholder ?? '', 'aria-label': step.label };
  const field = (step.multiline ? element('textarea', { class: 'field code', rows: '5', ...shared }) : element('input', { class: 'field', type: 'text', ...shared })) as Field;
  field.value = step.value;
  return field;
}

function forgetReason(session: WalkSession, input: Field, status: HTMLElement): void {
  session.textCheck.forgetSubmission();
  status.textContent = '';
  input.removeAttribute('aria-invalid');
  input.removeAttribute('aria-describedby');
}

// Code spans lines: Enter goes to the next one there, Cmd/Ctrl+Enter answers.
function answersOnEnter(session: WalkSession, step: TextStep, input: Field, submit: () => void): void {
  input.addEventListener('keydown', (pressed) => {
    const event = pressed as KeyboardEvent;
    const answering = event.key === 'Enter' && (step.checkedOnAnswer === true || session.textCheck.accepted) && (!step.multiline || event.metaKey || event.ctrlKey);
    if (!answering) return;
    event.preventDefault();
    submit();
  });
}

function submitting(session: WalkSession, step: TextStep, input: Field, check: () => void): () => void {
  const send = () => answer(session, input.value, input, input.value);
  if (step.checkedOnAnswer !== true) return () => (session.textCheck.accepted ? send() : undefined);
  return () => {
    session.textCheck.submit(send);
    check();
  };
}

export function drawText(session: WalkSession, step: TextStep): void {
  const { card, next } = session.elements;
  if (step.example) card.append(element('p', { class: 'hint example' }, icon('lightbulb'), ' ', element('code', {}, step.example)));
  const input = fieldOf(step);
  const status = element('div', { class: 'check', role: 'status', id: 'field-reason' });
  const check = () => session.post({ type: 'check', step: step.id, value: input.value });
  const typed = step.checkedOnAnswer === true ? () => forgetReason(session, input, status) : check;
  const submit = submitting(session, step, input, check);
  card.append(...wordChips(step, input, typed));
  input.addEventListener('input', typed);
  answersOnEnter(session, step, input, submit);
  next.onclick = submit;
  card.append(input, status);
  if (step.later) card.append(element('button', { type: 'button', class: 'action later', title: session.state.labels.writeLater, onclick: () => answer(session, '') }, step.later));
  input.focus();
  // An actor most often opens the step: the chips insert at its start until the author moves.
  if (step.chips) input.setSelectionRange(0, 0);
  session.textCheck.restart();
  if (step.checkedOnAnswer === true) next.disabled = false;
  else check();
}
