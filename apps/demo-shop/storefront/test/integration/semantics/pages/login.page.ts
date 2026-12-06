import { UI } from '@semantic-cucumber/cucumber';

// The session it sets is read on Browser.cookies, where it leads on the route.
export const LoginPage = UI.page({
  route: '/login',
  scope: UI.by.css('main'),
  access: 'public',
  description: 'Signing in',
  elements: {
    error: UI.components.alert(UI.by.testId('login-error'), { description: 'Why signing in failed' }),
    signIn: UI.components.button('Sign in'),
    email: UI.by.label('E-mail'),
    password: UI.by.label('Password'),
  },
});
