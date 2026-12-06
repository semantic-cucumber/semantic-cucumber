import { UI } from '@semantic-cucumber/cucumber';

export const LateShelfPage = UI.page({
  route: '/front/late-shelf',
  scope: UI.wholeScreen,
  access: 'public',
  description: 'The shelf, rendered after a call',
  elements: {
    banner: UI.components.element(UI.by.testId('banner'), { description: 'The welcome' }),
    dismiss: UI.components.button('Dismiss the welcome'),
    greet: UI.components.button('Greet again'),
    wait: UI.components.button('Wait'),
  },
});
