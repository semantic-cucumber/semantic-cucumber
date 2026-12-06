import { UI } from '@semantic-cucumber/cucumber';

export const CartPage = UI.page({
  route: '/cart',
  scope: UI.by.css('main'),
  access: 'authenticated',
  description: 'Cart',
  elements: {},
});
