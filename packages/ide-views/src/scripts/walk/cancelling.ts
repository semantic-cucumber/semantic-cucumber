import { element } from '../dom-element';
import { answersGiven, leave, type WalkSession } from './walk-session';

export function dismissConfirmation(session: WalkSession): void {
  session.confirming?.remove();
  session.confirming = undefined;
  session.elements.cancel.hidden = false;
}

// Back to the question as it was left: what was being typed stays.
function keepGoing(session: WalkSession): void {
  dismissConfirmation(session);
  session.elements.card.querySelector<HTMLElement>('input, textarea, .list')?.focus();
}

// Cancelling loses the answers given: the page asks first, in place of the button, never in a modal.
export function askToCancel(session: WalkSession): void {
  if (session.confirming) {
    keepGoing(session);
    return;
  }
  if (answersGiven(session.state) === 0) {
    leave(session, { type: 'cancel' });
    return;
  }
  // Keep going is answered again by Continue: a check coming back while the author decides must not move on.
  session.textCheck.forgetSubmission();
  const { cancel } = session.elements;
  const { labels } = session.state;
  cancel.hidden = true;
  const keep = element('button', { type: 'button', class: 'action primary', onclick: () => keepGoing(session) }, labels.keepGoing);
  const discard = element('button', { type: 'button', class: 'action', onclick: () => leave(session, { type: 'cancel' }) }, labels.discard);
  session.confirming = element('div', { class: 'confirm', role: 'alertdialog' }, element('span', {}, labels.discardAnswers), discard, keep);
  cancel.after(session.confirming);
  keep.focus();
}
