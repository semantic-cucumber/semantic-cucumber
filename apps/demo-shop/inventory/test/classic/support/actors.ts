import { signToken } from '../../../../shared/src/tokens.ts';
import { environment } from './environment';

export type Actor =
  | { kind: 'internal service'; rights: string[]; signedIn: boolean }
  | { kind: 'warehouse operator'; name: string }
  | { kind: 'visitor' };

export function authorizationHeaderOf(actor: Actor): Record<string, string> {
  switch (actor.kind) {
    case 'visitor':
      return {};
    case 'internal service':
      if (!actor.signedIn) return {};
      return bearer(signToken({ kind: 'service', sub: 'internal-service', rights: actor.rights }, environment.authSecret));
    case 'warehouse operator':
      return bearer(signToken({ kind: 'warehouse', sub: `${actor.name.toLowerCase()}@warehouse.demo-shop.test` }, environment.authSecret));
  }
}

function bearer(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}
