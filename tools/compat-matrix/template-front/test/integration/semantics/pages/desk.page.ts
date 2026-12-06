import { UI } from '@semantic-cucumber/cucumber';

export const DeskPage = UI.page({
  route: '/',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The lending desk',
  elements: {
    loans: UI.components.list(UI.by.testId('loan'), { fields: { book: '.book' }, description: 'The loans' }),
    lend: UI.components.button('Lend'),
    title: UI.by.label('Title'),
  },
});
