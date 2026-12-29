import { Actors } from '@semantic-cucumber/cucumber';
import type { Credentials } from '@semantic-cucumber/cucumber';

import { signToken } from '../../../../../shared/src/tokens.ts';
import { AUTH_SECRET } from '../auth-secret';

/** Someone of the shop who builds the catalogue: creates products, sets their prices, puts them on sale. */
export class Merchandiser extends Actors.Human {
  protected credentials(): Credentials {
    const email = `${this.name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@staff.demo-shop.test`;
    return { headers: { Authorization: `Bearer ${signToken({ kind: 'merchandiser', sub: email }, AUTH_SECRET)}` } };
  }
}
