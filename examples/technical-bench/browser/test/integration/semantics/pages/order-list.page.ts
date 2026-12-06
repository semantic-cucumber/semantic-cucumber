import { UI } from '@semantic-cucumber/cucumber';

/** A list whose rows CSS finds, and a dialog its test id finds: containers only the page can tell. */
export const OrderListPage = UI.page({
  route: '/order-list',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The orders to cancel or to archive',
  elements: {
    orders: UI.components.list(UI.by.css('li.order'), { fields: { number: '.number' }, actions: { cancel: 'Cancel' }, description: 'The orders' }),
    archiveDialog: UI.components.dialog(UI.by.testId('archive-dialog'), { confirm: UI.by.testId('confirm'), dismiss: 'Not now', description: 'The archiving to confirm' }),
  },
});
