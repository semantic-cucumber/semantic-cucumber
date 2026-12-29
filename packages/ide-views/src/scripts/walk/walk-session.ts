import type { WizardState } from '@semantic-cucumber/cucumber/lsp-protocol';

import type { WalkMessage } from '../../messages/wizard-messages';
import { byId } from '../dom-element';
import { flightFrom, type Flight } from './flight';
import { TextCheck } from './text-check';

export type Preview = NonNullable<WizardState['preview']>;

export interface WalkElements {
  readonly trail: HTMLElement;
  readonly card: HTMLElement;
  readonly preview: HTMLElement;
  readonly previewTitle: HTMLElement;
  readonly file: HTMLElement;
  readonly code: HTMLElement;
  readonly back: HTMLButtonElement;
  readonly cancel: HTMLButtonElement;
  readonly next: HTMLButtonElement;
}

export interface WalkSession {
  readonly elements: WalkElements;
  readonly post: (message: WalkMessage) => void;
  state: WizardState;
  readonly textCheck: TextCheck;
  // Where an answer left from, measured as it leaves: by the time the server answers, the page has redrawn it away.
  flight: Flight | undefined;
  shown: Preview | undefined;
  confirming: HTMLElement | undefined;
}

export function walkElements(): WalkElements {
  return {
    trail: byId('trail'),
    card: byId('card'),
    preview: byId('preview'),
    previewTitle: byId('previewTitle'),
    file: byId('file'),
    code: byId('code'),
    back: byId('back'),
    cancel: byId('cancel'),
    next: byId('next'),
  };
}

export function walkSession(elements: WalkElements, post: (message: WalkMessage) => void, state: WizardState): WalkSession {
  return { elements, post, state, textCheck: new TextCheck(), flight: undefined, shown: undefined, confirming: undefined };
}

export function leave(session: WalkSession, message: WalkMessage): void {
  session.textCheck.forgetSubmission();
  session.post(message);
}

export function depart(session: WalkSession, from: Element | undefined, label: string | undefined): void {
  session.flight = flightFrom(from, label);
}

export function answer(session: WalkSession, value: string, from?: Element, label?: string): void {
  const { step } = session.state;
  if (step === undefined) return;
  depart(session, from, label);
  session.post({ type: 'answer', step: step.id, value });
}

export function showContinue(session: WalkSession, disabled: boolean): void {
  const { next } = session.elements;
  next.hidden = false;
  next.textContent = session.state.labels.next;
  next.disabled = disabled;
}

// A server before the count of answers recalled each answer by a line of the recap.
export function answersGiven(state: WizardState): number {
  return state.answered ?? state.recap.lines.length;
}
