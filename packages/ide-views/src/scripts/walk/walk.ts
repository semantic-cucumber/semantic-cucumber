import type { WizardState, WizardStep } from '@semantic-cucumber/cucumber/lsp-protocol';

import type { CheckOutcome, WalkMessage } from '../../messages/wizard-messages';
import { icon } from '../codicon';
import { element } from '../dom-element';
import { askToCancel, dismissConfirmation } from './cancelling';
import { drawChecks } from './checks';
import { drawChoice } from './choice';
import { drawFiles } from './files';
import { drawPreview } from './preview';
import { drawText } from './text';
import { drawTrail } from './trail';
import { answersGiven, leave, showContinue, walkSession, type WalkElements, type WalkSession } from './walk-session';

export interface Walk {
  show(state: WizardState): void;
  cancel(): void;
  checked(outcome: CheckOutcome): void;
}

function drawFinished(session: WalkSession): void {
  const { card, next } = session.elements;
  const { labels } = session.state;
  if (!session.state.finished) return;
  const summary = (session.state.summary ?? []).map((line) => element('p', { class: 'hint' }, line));
  card.append(element('div', { class: 'ready' }, icon('pass'), element('strong', {}, labels.ready)), ...drawFiles(session), ...summary);
  next.hidden = false;
  next.textContent = labels.finish;
  next.onclick = () => session.post({ type: 'finish' });
  next.focus();
}

function drawBlocked(session: WalkSession, step: WizardStep): void {
  const reason = element('div', {}, element('strong', {}, step.question), element('p', { class: 'hint' }, step.hint ?? ''));
  session.elements.card.append(element('div', { class: 'blocked' }, icon('warning'), reason));
}

function drawQuestion(session: WalkSession, step: WizardStep): void {
  const { card } = session.elements;
  card.append(element('h2', {}, step.question));
  if (step.hint) card.append(element('p', { class: 'hint' }, step.hint));
}

function drawStep(session: WalkSession, step: WizardStep): void {
  if (step.kind === 'blocked') return drawBlocked(session, step);
  drawQuestion(session, step);
  switch (step.kind) {
    case 'choice':
      return drawChoice(session, step);
    case 'checks':
      showContinue(session, false);
      return drawChecks(session, step);
    case 'text':
      showContinue(session, true);
      return drawText(session, step);
  }
}

function draw(session: WalkSession): void {
  const { back, cancel, card, next } = session.elements;
  dismissConfirmation(session);
  back.textContent = session.state.labels.back;
  cancel.textContent = session.state.labels.cancel;
  drawTrail(session);
  drawPreview(session);
  card.replaceChildren();
  back.disabled = answersGiven(session.state) === 0;
  next.hidden = true;
  next.disabled = false;
  if (session.state.step === undefined) drawFinished(session);
  else drawStep(session, session.state.step);
}

function refuse(session: WalkSession, message: string | undefined): void {
  const { card } = session.elements;
  const status = card.querySelector('.check');
  if (status) {
    status.textContent = message ?? '';
    status.classList.remove('ok');
  }
  const field = card.querySelector<HTMLElement>('.field');
  field?.setAttribute('aria-invalid', 'true');
  field?.setAttribute('aria-describedby', 'field-reason');
  field?.focus();
}

function answerOnCheck(session: WalkSession, outcome: CheckOutcome): void {
  const answering = session.textCheck.submissionChecked();
  if (answering === undefined) return;
  if (outcome.ok) answering();
  else refuse(session, outcome.message);
}

function sayCheck(session: WalkSession, outcome: CheckOutcome): void {
  session.textCheck.recordOutcome(outcome.ok);
  session.elements.next.disabled = !outcome.ok;
  const status = session.elements.card.querySelector('.check');
  if (!status) return;
  status.textContent = outcome.message ?? '';
  status.classList.toggle('ok', outcome.ok);
}

function checked(session: WalkSession, outcome: CheckOutcome): void {
  const step = session.state.step;
  if (!step || outcome.step !== step.id) return;
  if (outcome.preview) {
    session.state = { ...session.state, preview: outcome.preview };
    drawPreview(session, true);
  }
  if (step.kind === 'text' && step.checkedOnAnswer) answerOnCheck(session, outcome);
  else sayCheck(session, outcome);
}

export function createWalk(elements: WalkElements, post: (message: WalkMessage) => void): Walk {
  let session: WalkSession | undefined;
  elements.back.addEventListener('click', () => {
    if (session !== undefined) leave(session, { type: 'back' });
  });
  const cancel = () => (session === undefined ? post({ type: 'cancel' }) : askToCancel(session));
  elements.cancel.addEventListener('click', cancel);
  return {
    show: (state) => {
      session ??= walkSession(elements, post, state);
      session.state = state;
      draw(session);
    },
    cancel,
    checked: (outcome) => {
      if (session !== undefined) checked(session, outcome);
    },
  };
}
