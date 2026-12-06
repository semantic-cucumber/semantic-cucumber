import { PageRole, UI } from '@semantic-cucumber/cucumber';

// 401: unlike the 403, it links to the remedy.
export const UnauthorizedPage = UI.page({
  route: '/unauthorized',
  scope: UI.by.css('main'),
  role: PageRole.UNAUTHENTICATED,
  description: 'Sign-in required',
  elements: {
    notice: UI.components.alert(UI.by.testId('unauthorized'), { fields: { heading: 'h2' }, description: 'The sign-in required notice' }),
    signIn: UI.components.link('Sign in to continue'),
  },
});
