import { UI } from '@semantic-cucumber/cucumber';

/** A page with two dialogs, only one of them declared, their confirm buttons sharing a test id. */
export const DialogsPage = UI.page({
  route: '/dialogs',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Two dialogs to confirm',
  elements: {
    cancelDialog: UI.components.dialog('Cancel this order?', { confirm: UI.by.testId('confirm'), dismiss: UI.components.button('Keep it'), description: 'The cancellation to confirm' }),
    outcome: UI.components.element(UI.by.testId('outcome'), { description: 'What became of the order' }),
  },
});
