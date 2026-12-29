import type { WizardState, WizardStep } from '@semantic-cucumber/cucumber/lsp-protocol';

import type { CheckOutcome, MessageToWizardPage, WizardPageMessage } from '../src/messages/wizard-messages';
import { wizardPage } from '../src/wizard-page';
import { openInEditor } from './page-in-editor';
import { TEST_HOST } from './test-host';
import { stateOf } from './wizard.fixture';

export interface WalkOnPage {
  show(state: WizardState): void;
  cancel(): void;
  checked(outcome: CheckOutcome): void;
}

export function walkPage(step: WizardStep, answered = 0): { walk: WalkOnPage; posted: WizardPageMessage[] } {
  const editor = openInEditor<MessageToWizardPage, WizardPageMessage>(wizardPage(TEST_HOST));
  editor.posted.splice(0);
  const walk: WalkOnPage = {
    show: (state) => editor.send({ type: 'state', state }),
    cancel: () => document.getElementById('cancel')!.click(),
    checked: (outcome) => editor.send({ type: 'check', ...outcome }),
  };
  walk.show(stateOf({ answered, step }));
  return { walk, posted: editor.posted };
}

export const press = (focused: Element, key: string) => focused.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

export const typeInto = (field: Element, text: string) => {
  if (!(field instanceof HTMLInputElement)) throw new Error('no field to type in');
  field.value = text;
  field.dispatchEvent(new Event('input', { bubbles: true }));
};
