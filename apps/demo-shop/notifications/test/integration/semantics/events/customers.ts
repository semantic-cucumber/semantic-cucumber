import { Events } from '@semantic-cucumber/cucumber';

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

export const customerRegistered = Events.message<Registration>({ topic: 'customers', event: 'CustomerRegistered' });
export const customerDeleted = Events.message<AccountDeletion>({ topic: 'customers', event: 'CustomerDeleted' });
