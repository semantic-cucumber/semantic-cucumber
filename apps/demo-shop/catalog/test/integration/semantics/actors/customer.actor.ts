import { Actors } from '@semantic-cucumber/cucumber';
import type { Credentials } from '@semantic-cucumber/cucumber';

import { signToken } from '../../../../../shared/src/tokens.ts';
import { AUTH_SECRET } from '../auth-secret';

/** A customer of the shop, signed in: the catalogue is theirs to read, not to change. */
export class Customer extends Actors.Human {
  protected credentials(): Credentials {
    const email = `${this.name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@demo-shop.test`;
    return { headers: { Authorization: `Bearer ${signToken({ kind: 'customer', sub: email }, AUTH_SECRET)}` } };
  }
}
