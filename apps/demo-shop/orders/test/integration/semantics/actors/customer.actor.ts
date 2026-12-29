import { Actors } from '@semantic-cucumber/cucumber';
import type { Credentials } from '@semantic-cucumber/cucumber';

import { signToken } from '../../../../../shared/src/tokens.ts';
import { AUTH_SECRET } from '../auth-secret';

/** A customer's address, derived from the name: the same for an actor and for an owner named in a phrase. */
export function customerEmail(name: string): string {
  return `${name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@demo-shop.test`;
}

/**
 * A customer of the shop, signed in by default. Being signed out is a fact of the
 * scenario (`Given.ActorSignedOut`), which the library applies: it stops presenting
 * these credentials.
 */
export class Customer extends Actors.Human {
  // Derived from the name, so a scenario never carries a second fixture that could
  // drift from the customer it introduced.
  get email(): string {
    return customerEmail(this.name);
  }

  // A customer's orders are their own scope: an order placed by "Bob" is out of Alice's reach.
  protected override scopes(): readonly string[] {
    return [this.name];
  }

  protected credentials(): Credentials {
    return { headers: { Authorization: `Bearer ${signToken({ kind: 'customer', sub: this.email }, AUTH_SECRET)}` } };
  }
}
