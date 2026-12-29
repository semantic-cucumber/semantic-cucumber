import { Actors } from '@semantic-cucumber/cucumber';
import type { Credentials } from '@semantic-cucumber/cucumber';

import { signToken } from '../../../../../shared/src/tokens.ts';
import { AUTH_SECRET } from '../auth-secret';

/** A customer's e-mail, derived from the name: the same for an actor and for an order named in a phrase. */
export function customerEmail(name: string): string {
  return `${name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@demo-shop.test`;
}

/** A customer of the shop, signed in, who follows their parcels. */
export class Customer extends Actors.Human {
  get email(): string {
    return customerEmail(this.name);
  }

  // A customer's orders are their own scope: the parcel of an order of "Alice" is out of Bob's reach.
  protected override scopes(): readonly string[] {
    return [this.name];
  }

  protected credentials(): Credentials {
    return { headers: { Authorization: `Bearer ${signToken({ kind: 'customer', sub: this.email }, AUTH_SECRET)}` } };
  }
}
