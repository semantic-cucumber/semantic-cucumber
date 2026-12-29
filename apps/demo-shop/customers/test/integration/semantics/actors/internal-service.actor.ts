import { Actors } from '@semantic-cucumber/cucumber';
import type { Credentials } from '@semantic-cucumber/cucumber';

import { signToken } from '../../../../../shared/src/tokens.ts';
import { AUTH_SECRET } from '../auth-secret';

/** Any internal service reading where a customer is delivered — shipping, for one. Its rights come from the scenario. */
export class InternalService extends Actors.Service {
  protected credentials(): Credentials {
    const token = signToken({ kind: 'service', sub: 'internal-service', rights: this.roles }, AUTH_SECRET);
    return { headers: { Authorization: `Bearer ${token}` } };
  }
}
