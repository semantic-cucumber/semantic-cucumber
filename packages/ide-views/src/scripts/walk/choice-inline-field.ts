import type { WizardOption } from '@semantic-cucumber/cucumber/lsp-protocol';

import { element } from '../dom-element';
import { answer, showContinue, type WalkSession } from './walk-session';

type InputOption = WizardOption & { readonly input: NonNullable<WizardOption['input']> };

// An example is a whole value: it takes the place of what was typed, to be adjusted from there.
function examples(option: InputOption, field: HTMLInputElement, check: () => void): HTMLElement | undefined {
  const chips = option.input.chips ?? [];
  if (chips.length === 0) return undefined;
  const write = (label: string) => {
    field.value = label;
    field.focus();
    check();
  };
  return element('div', { class: 'chips' }, ...chips.map((chip) => element('button', { type: 'button', class: 'chip', title: chip.title, onclick: () => write(chip.label) }, chip.label)));
}

function continueOnceAccepted(session: WalkSession, send: () => void): void {
  showContinue(session, true);
  session.elements.next.onclick = send;
  session.textCheck.recordOutcome(false);
}

// The keys typed belong to the field, not to the list around it: only Escape still cancels.
function keepKeys(field: HTMLInputElement, send: () => void): void {
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') return;
    event.stopPropagation();
    if (event.key === 'Enter') {
      event.preventDefault();
      send();
    }
  });
}

// Choosing the option and typing its value make one answer, the value checked as typed for the preview.
export function inlineField(session: WalkSession, step: { readonly id: string }, option: InputOption, typed: string, remember: (value: string) => void): HTMLElement {
  const field = element('input', { class: 'field inline', type: 'text', spellcheck: 'false', placeholder: option.input.placeholder ?? '', 'aria-label': option.label });
  field.value = typed;
  const check = () => {
    remember(field.value);
    session.post({ type: 'check', step: step.id, value: option.id + ':' + field.value, preview: true });
  };
  const send = () => {
    if (session.textCheck.accepted) answer(session, option.id + ':' + field.value, field, field.value);
  };
  field.addEventListener('input', check);
  keepKeys(field, send);
  continueOnceAccepted(session, send);
  setTimeout(() => {
    field.focus();
    check();
  });
  return element('div', { class: 'inline' }, field, examples(option, field, check), element('div', { class: 'check', role: 'status' }));
}
