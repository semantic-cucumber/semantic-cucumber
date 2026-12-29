import { Actors } from '@semantic-cucumber/cucumber';
import type { Credentials } from '@semantic-cucumber/cucumber';

import { signToken } from '../../../../../shared/src/tokens.ts';
import { AUTH_SECRET } from '../auth-secret';

function slugOf(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '.');
}

/** A customer's e-mail, derived from the name: the same for an actor and for an account named in a phrase. */
export function customerEmail(name: string): string {
  return `${slugOf(name)}@demo-shop.test`;
}

/** A customer's account id, derived from the name, so a phrase can name another customer's account. */
export function customerIdOf(name: string): string {
  return `c-${slugOf(name)}`;
}

/** A customer of the shop, signed in by default with the token customers itself would give. */
export class Customer extends Actors.Human {
  get email(): string {
    return customerEmail(this.name);
  }

  get customerId(): string {
    return customerIdOf(this.name);
  }

  protected credentials(): Credentials {
    return { headers: { Authorization: `Bearer ${signToken({ kind: 'customer', sub: this.email }, AUTH_SECRET)}` } };
  }
}
