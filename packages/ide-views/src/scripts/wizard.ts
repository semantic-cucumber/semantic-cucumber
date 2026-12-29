import type { WizardState } from '@semantic-cucumber/cucumber/lsp-protocol';

import { hostBridge } from '../host-bridge';
import type { MessageToWizardPage, WizardPageMessage } from '../messages/wizard-messages';
import { byId } from './dom-element';
import { dispatchTo } from './message-dispatch';
import { createWalk } from './walk/walk';
import { walkElements } from './walk/walk-session';

const bridge = hostBridge<MessageToWizardPage, WizardPageMessage>();
const walk = createWalk(walkElements(), (message) => bridge.post(message));

function showState(state: WizardState): void {
  byId('title').textContent = state.title;
  byId('subject').textContent = state.subject;
  walk.show(state);
}

bridge.onMessage(dispatchTo<MessageToWizardPage>({ state: ({ state }) => showState(state), check: (outcome) => walk.checked(outcome) }));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') walk.cancel();
});
bridge.post({ type: 'ready' });
