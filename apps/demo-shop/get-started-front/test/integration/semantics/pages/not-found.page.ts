import { PageRole, UI } from '@semantic-cucumber/cucumber';

export const NotFoundPage = UI.page({
  route: '/not-found',
  scope: UI.by.css('main'),
  role: PageRole.NOT_FOUND,
  description: 'Not found',
  elements: {},
});
