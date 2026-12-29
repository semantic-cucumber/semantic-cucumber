import { UI } from '@semantic-cucumber/cucumber';

/** A page that notes it was seen once a slow call answers, after it loaded, and stamps itself on a gesture. */
export const LatePage = UI.page({
  route: '/late',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'A page that writes after it loaded',
  elements: {
    stamped: UI.components.element(UI.by.testId('stamped'), { description: 'What the page says once stamped' }),
    stamp: UI.components.button('Stamp the page'),
    receipt: UI.components.element(UI.by.testId('receipt'), { description: 'The receipt drawn with the stamp' }),
    stampError: UI.components.element(UI.by.testId('stamp-error'), { description: 'What the page says of a stamp refused' }),
    seen: UI.components.element(UI.by.testId('seen'), { description: 'What the page says once its slow call answered' }),
  },
});
