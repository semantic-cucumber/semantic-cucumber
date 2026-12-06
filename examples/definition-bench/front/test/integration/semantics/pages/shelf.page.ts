import { UI } from '@semantic-cucumber/cucumber';

export const ShelfPage = UI.page({
  route: '/front/shelf',
  scope: UI.wholeScreen,
  access: 'public',
  description: 'The shelf',
  elements: {
    items: UI.components.list(UI.by.testId('shelf-item'), { description: 'The items on the shelf' }),
    toast: UI.components.element(UI.by.testId('toast'), { description: 'The notice of a save' }),
    banner: UI.components.element(UI.by.testId('banner'), { description: 'The welcome' }),
    show: UI.components.button('Show the lamp'),
    save: UI.components.button('Save'),
    dismiss: UI.components.button('Dismiss the welcome'),
    greet: UI.components.button('Greet again'),
    wait: UI.components.button('Wait'),
    remember: UI.components.button('Remember the lamp'),
    finish: UI.components.button('Finish'),
  },
});
