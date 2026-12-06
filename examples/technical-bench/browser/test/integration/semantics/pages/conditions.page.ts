import { UI } from '@semantic-cucumber/cucumber';

/** A page that says what it reads of the browser it runs in. */
export const ConditionsPage = UI.page({
  route: '/conditions',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'What the page reads of its browser',
  elements: {
    now: UI.components.element(UI.by.testId('now'), { description: 'The instant the page reads as now' }),
    network: UI.components.element(UI.by.testId('network'), { description: 'Whether the page has a network' }),
    width: UI.components.element(UI.by.testId('width'), { description: 'The width of the screen' }),
    geolocation: UI.components.element(UI.by.testId('geolocation'), { description: 'Whether the page may locate the user' }),
  },
});
