import { Actors } from '@semantic-cucumber/cucumber';
import type { Credentials } from '@semantic-cucumber/cucumber';

import { signToken } from '../../../../../shared/src/tokens.ts';
import { AUTH_SECRET } from '../auth-secret';

/**
 * Any internal service calling inventory — orders today, possibly others tomorrow. Named
 * after what the contract tells apart (a service token and its rights), not after one
 * caller. Two axes, both set by the scenario: whether it presents a token (401, `Given.ActorSignedOut`) and
 * which rights the token carries (403), granted through `Given.ActorHasRoles`.
 */
export class InternalService extends Actors.Service {
  protected credentials(): Credentials {
    const token = signToken({ kind: 'service', sub: 'internal-service', rights: this.roles }, AUTH_SECRET);
    return { headers: { Authorization: `Bearer ${token}` } };
  }
}
