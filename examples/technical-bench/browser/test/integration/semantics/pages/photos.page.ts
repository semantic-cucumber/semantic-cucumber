import { UI } from '@semantic-cucumber/cucumber';

/** A page that downloads its photo by fetch and shows it through a blob address. */
export const PhotosPage = UI.page({
  route: '/photos',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'The photo of the day',
  elements: {
    photo: UI.components.element(UI.by.testId('photo'), { description: 'The photo shown' }),
    width: UI.components.element(UI.by.testId('photo-width'), { description: 'The width of the photo the browser decoded' }),
  },
});
