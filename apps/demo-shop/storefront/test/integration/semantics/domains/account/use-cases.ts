import { UI, UseCases } from '@semantic-cucumber/cucumber';
import type { Actor } from '@semantic-cucumber/cucumber';

import { AccountPage } from '../../pages/account.page';
import { LoginPage } from '../../pages/login.page';

const fillCredentials = async (visitor: Actor, email: string, password: string): Promise<void> => {
  await visitor.fill(LoginPage.email, email);
  await visitor.fill(LoginPage.password, password);
};

export const signIn = UseCases.create({
  description: 'Sign in',
  ui: {
    byButton: {
      access: 'login',
      exec: async (visitor: Actor, { email, password }: { email: string; password: string }) => {
        await visitor.open(LoginPage);
        await fillCredentials(visitor, email, password);
        await visitor.click(LoginPage.signIn);
      },
    },
    byEnterKey: {
      access: 'login',
      exec: async (visitor: Actor, { email, password }: { email: string; password: string }) => {
        await visitor.open(LoginPage);
        await fillCredentials(visitor, email, password);
        await visitor.press('Enter');
      },
    },
  },
});

export const signOut = UseCases.create({
  description: 'Sign out',
  ui: {
    access: 'authenticated',
    exec: async (customer) => {
      await customer.open(AccountPage);
      await customer.click(AccountPage.signOut);
    },
  },
});

export const addAddress = UseCases.create({
  description: 'Add an address',
  ui: {
    access: 'authenticated',
    exec: async (customer, { line, postalCode, city }: { readonly line: string; readonly postalCode: string; readonly city: string }) => {
      await customer.open(AccountPage);
      await customer.click(AccountPage.addAddress);
      await customer.fill(AccountPage.street, line);
      await customer.fill(AccountPage.postalCode, postalCode);
      await customer.fill(AccountPage.city, city);
      await customer.press('Enter');
    },
  },
});

export const makeDefaultAddress = UseCases.create({
  description: 'Make an address the default',
  ui: {
    access: 'authenticated',
    exec: async (customer, { address }: { address: string }) => {
      await customer.open(AccountPage);
      await customer.click(UI.by.role('button', { name: `Make ${address} the default` }));
    },
  },
});

export const closeAccount = UseCases.create({
  description: 'Close the account',
  ui: {
    access: 'authenticated',
    exec: async (customer) => {
      await customer.open(AccountPage);
      await customer.click(AccountPage.closeAccount);
      await customer.confirm(AccountPage.closeDialog);
    },
  },
});
