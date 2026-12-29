import type { ComposedStep, WizardState } from '@semantic-cucumber/cucumber/lsp-protocol';

import { hostBridge } from '../host-bridge';
import type { Composed, ComposerPageMessage, ComposerTexts, MessageToComposerPage } from '../messages/composer-messages';
import { ComposerBox } from './composer/composer-box';
import { dragItemsOnSteps } from './composer/item-drag';
import { ScenarioEditor, type MarkedLine } from './composer/scenario-editor';
import { drawTasks } from './composer/tasks';
import { UseCaseDialog } from './composer/use-case-dialog';
import { byId } from './dom-element';
import { dispatchTo } from './message-dispatch';
import { pageTexts } from './page-texts';
import { createWalk } from './walk/walk';
import { walkElements } from './walk/walk-session';

const texts = pageTexts<ComposerTexts>();
const bridge = hostBridge<MessageToComposerPage, ComposerPageMessage>();
const post = (message: ComposerPageMessage) => bridge.post(message);
const band = byId('band');
const observed = byId('observed');
const editor = new ScenarioEditor(texts, post);
const box = new ComposerBox(editor, post);
const dialog = new UseCaseDialog(byId('use-case-modal'), observed, post);
const walk = createWalk(walkElements(), post);

function showObserved(html: string): void {
  observed.innerHTML = html;
  observed.hidden = html === '';
}

function markedLines(steps: readonly ComposedStep[]): MarkedLine[] {
  return steps.flatMap(({ fromBackground, line, mark }) => (fromBackground || mark === undefined ? [] : [{ line, mark }]));
}

function showComposed(composed: Composed): void {
  byId('title').textContent = composed.title === '' ? texts.newScenario : composed.title;
  showObserved(composed.observed);
  dialog.offer(composed.useCaseModal, composed.title);
  byId('write').textContent = composed.write;
  editor.showMarks(markedLines(composed.steps));
  drawTasks(composed.tasks, texts, post);
  box.show(composed.html, composed.steps);
}

function openBand(line: number | undefined, state: WizardState): void {
  band.hidden = false;
  document.body.classList.add('editing');
  walk.show(state);
  box.fill(line);
}

function closeBand(): void {
  band.hidden = true;
  document.body.classList.remove('editing');
  box.stopFilling();
}

function select(start: number, end: number): void {
  document.body.classList.remove('scenario-folded');
  editor.select(start, end);
  box.markCurrent();
}

function foldScenarioOnItsHeading(): void {
  const fold = byId('fold-scenario');
  fold.addEventListener('click', () => fold.setAttribute('aria-expanded', String(!document.body.classList.toggle('scenario-folded'))));
}

function observeOnItsButton(): void {
  observed.addEventListener('click', (event) => {
    if (!(event.target as Element).closest('[data-observe]')) return;
    if (dialog.isOffered()) dialog.open();
    else post({ type: 'observe' });
  });
}

function foldObservedBandOnItsHeading(): void {
  observed.addEventListener('click', (event) => {
    if ((event.target as Element).closest('.observed-heading')) observed.classList.toggle('folded');
  });
}

editor.onCaretMoved(() => box.markCurrent());
byId('write').addEventListener('click', () => post({ type: 'write' }));
foldScenarioOnItsHeading();
observeOnItsButton();
foldObservedBandOnItsHeading();
dragItemsOnSteps(post, () => editor.flushEdit());
bridge.onMessage(
  dispatchTo<MessageToComposerPage>({
    scenario: ({ text }) => editor.showEcho(text),
    runStarted: () => dialog.showRun(),
    runEvent: ({ event }) => dialog.followRun(event),
    runEnded: (end) => dialog.endRun(end),
    composed: (composed) => showComposed(composed),
    state: ({ line, state }) => openBand(line, state),
    observed: ({ html }) => showObserved(html),
    select: ({ start, end }) => select(start, end),
    check: (outcome) => walk.checked(outcome),
    closeBand: () => closeBand(),
  }),
);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !band.hidden) walk.cancel();
});
post({ type: 'ready', screenWidth: window.screen.availWidth });
