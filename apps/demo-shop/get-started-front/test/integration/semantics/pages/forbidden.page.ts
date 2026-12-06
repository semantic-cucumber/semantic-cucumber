import { PageRole, UI } from '@semantic-cucumber/cucumber';

export const ForbiddenPage = UI.page({
  route: '/forbidden',
  scope: UI.by.css('main'),
  role: PageRole.FORBIDDEN,
  description: 'Forbidden',
  elements: {},
});
