import { UI } from '@semantic-cucumber/cucumber';

export const AccountPage = UI.page({
  route: '/account',
  scope: UI.by.css('main'),
  access: 'authenticated',
  description: 'The account',
  elements: {
    signedIn: UI.components.element(UI.by.testId('signed-in'), { fields: { email: '.email' }, description: 'Who is signed in' }),
    addresses: UI.components.list(UI.by.testId('address-row'), { fields: { address: '.line', preference: '.preference' }, description: 'The addresses' }),
    newAddress: UI.components.dialog('New address', { confirm: 'Save', dismiss: 'Cancel', description: 'An address to add' }),
    closeDialog: UI.components.dialog('Close your account?', { confirm: 'Yes, close it', dismiss: 'Keep it', description: 'The closing to confirm' }),
    signOut: UI.components.button('Sign out'),
    addAddress: UI.components.button('Add an address'),
    closeAccount: UI.components.button('Close my account'),
    street: UI.by.label('Street'),
    postalCode: UI.by.label('Postal code'),
    city: UI.by.label('City'),
  },
});
