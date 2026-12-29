import { Actors } from '@semantic-cucumber/cucumber';
import type { Credentials } from '@semantic-cucumber/cucumber';

import { signToken } from '../../../../../shared/src/tokens.ts';
import { AUTH_SECRET } from '../auth-secret';

/** Someone of the shop's support, who may cancel any order and alone refunds one. */
export class SupportAgent extends Actors.Human {
  get email(): string {
    return `${this.name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@support.demo-shop.test`;
  }

  protected credentials(): Credentials {
    return { headers: { Authorization: `Bearer ${signToken({ kind: 'support', sub: this.email }, AUTH_SECRET)}` } };
  }
}
