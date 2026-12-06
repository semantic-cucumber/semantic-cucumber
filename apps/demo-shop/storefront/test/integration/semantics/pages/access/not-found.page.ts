import { PageRole, UI } from '@semantic-cucumber/cucumber';

export const NotFoundPage = UI.page({
  route: '/not-found',
  scope: UI.by.css('main'),
  role: PageRole.NOT_FOUND,
  description: 'Page not found',
  elements: {
    notice: UI.components.alert(UI.by.testId('not-found'), { fields: { heading: 'h2' }, description: 'The not found notice' }),
  },
});
