import { Messages } from '@semantic-cucumber/cucumber';

/** A new account, as customers announces it. */
export interface Registration {
  customerId: string;
  email: string;
  name: string;
}

/** A deleted account, with the e-mail it had, as customers announces it. */
export interface AccountDeletion {
  customerId: string;
  email: string;
}

export const customerRegistered = Messages.create<Registration>({ topic: 'customers', name: 'CustomerRegistered' });
export const customerDeleted = Messages.create<AccountDeletion>({ topic: 'customers', name: 'CustomerDeleted' });
