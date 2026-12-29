import { UI } from '@semantic-cucumber/cucumber';

/** A sign-in that keeps its token in sessionStorage, and a page that says who that token belongs to. */
export const SessionPage = UI.page({
  route: '/app',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Who is signed in',
  elements: {
    identity: UI.components.element(UI.by.testId('identity'), { description: 'The name the service reads from the token' }),
    signIn: UI.components.button('Sign in'),
    whoAmI: UI.components.button('Who am I'),
    // The page shows it to nobody: a member asking for it is refused.
    adminTools: UI.components.button('Admin tools'),
    name: UI.by.label('Name'),
    whereFrom: UI.components.button('Where am I from'),
    locale: UI.components.element(UI.by.testId('locale'), { description: 'The language and time zone the page sees' }),
  },
});
