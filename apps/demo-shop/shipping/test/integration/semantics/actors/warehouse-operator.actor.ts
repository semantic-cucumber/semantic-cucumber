import { Actors } from '@semantic-cucumber/cucumber';
import type { Credentials } from '@semantic-cucumber/cucumber';

import { signToken } from '../../../../../shared/src/tokens.ts';
import { AUTH_SECRET } from '../auth-secret';

/** Someone of the warehouse, who prepares the parcels and hands them over to the carrier. */
export class WarehouseOperator extends Actors.Human {
  protected credentials(): Credentials {
    const email = `${this.name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@staff.demo-shop.test`;
    return { headers: { Authorization: `Bearer ${signToken({ kind: 'warehouse', sub: email }, AUTH_SECRET)}` } };
  }
}
