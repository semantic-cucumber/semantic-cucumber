import { PageRole, UI } from '@semantic-cucumber/cucumber';

export const ForbiddenPage = UI.page({
  route: '/forbidden',
  scope: UI.by.css('main'),
  role: PageRole.FORBIDDEN,
  description: 'Access denied',
  elements: {
    notice: UI.components.alert(UI.by.testId('forbidden'), { fields: { heading: 'h2' }, description: 'The access denied notice' }),
  },
});
