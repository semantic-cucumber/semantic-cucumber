import { UI } from '@semantic-cucumber/cucumber';

/** A board whose buttons hold an icon and no name. */
export const BoardPage = UI.page({
  route: '/board',
  scope: [UI.by.css('.board-head'), UI.by.css('main')],
  access: 'public',
  description: 'The board',
  elements: {
    title: UI.components.element(UI.by.testId('board-title'), { description: 'The title of the board' }),
    bold: UI.by.css('.toolbar .icon-bold'),
    next: UI.by.css('.arrows .next'),
    previous: UI.by.css('.arrows .previous'),
  },
});
