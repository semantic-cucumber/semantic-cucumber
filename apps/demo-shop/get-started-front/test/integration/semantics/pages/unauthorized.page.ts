import { PageRole, UI } from '@semantic-cucumber/cucumber';

export const UnauthorizedPage = UI.page({
  route: '/unauthorized',
  scope: UI.by.css('main'),
  role: PageRole.UNAUTHENTICATED,
  description: 'Unauthorized',
  elements: {},
});
