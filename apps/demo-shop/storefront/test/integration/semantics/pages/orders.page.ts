import { UI } from '@semantic-cucumber/cucumber';

export const OrdersPage = UI.page({
  route: '/orders',
  scope: UI.by.css('main'),
  access: 'authenticated',
  description: 'The order history',
  elements: {
    orders: UI.components.list(UI.by.testId('order-row'), { fields: { id: '.id', status: '.status' }, description: 'The orders of the customer' }),
  },
});
