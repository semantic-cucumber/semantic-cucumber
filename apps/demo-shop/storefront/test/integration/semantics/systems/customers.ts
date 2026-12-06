import { Operation, Systems } from '@semantic-cucumber/system';

const signIn = Operation.command({
  description: 'Sign in',
  match: { method: 'POST', path: '/sessions' },
});

const myProfile = Operation.query({
  description: 'Read my profile',
  match: { method: 'GET', path: '/customers/me' },
});

const addAddress = Operation.command({
  description: 'Add an address',
  match: { method: 'POST', path: '/customers/me/addresses' },
});

const makeDefaultAddress = Operation.command({
  description: 'Choose the default address',
  match: { method: 'POST', path: '/customers/me/addresses/:addressId/default' },
});

const closeAccount = Operation.command({
  description: 'Close my account',
  match: { method: 'DELETE', path: '/customers/me' },
});

export const customers = Systems.ExternalAPI.create({
  name: 'customers',
  operations: { signIn, myProfile, addAddress, makeDefaultAddress, closeAccount },
});
