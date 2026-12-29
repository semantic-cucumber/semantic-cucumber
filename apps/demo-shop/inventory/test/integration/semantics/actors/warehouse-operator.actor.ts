import { Actors } from '@semantic-cucumber/cucumber';
import type { Credentials } from '@semantic-cucumber/cucumber';

import { signToken } from '../../../../../shared/src/tokens.ts';
import { AUTH_SECRET } from '../auth-secret';

/** Someone of the warehouse: says what arrived, and when the next delivery comes. */
export class WarehouseOperator extends Actors.Human {
  protected credentials(): Credentials {
    const email = `${this.name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@warehouse.demo-shop.test`;
    return { headers: { Authorization: `Bearer ${signToken({ kind: 'warehouse', sub: email }, AUTH_SECRET)}` } };
  }
}
