import { UI } from '@semantic-cucumber/cucumber';

/** A page that reads its price while it loads, then again when asked. */
export const PricePage = UI.page({
  route: '/price',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The price of the day',
  elements: {
    price: UI.components.element(UI.by.testId('price'), { description: 'The price shown' }),
    refresh: UI.components.button('Refresh'),
  },
});
