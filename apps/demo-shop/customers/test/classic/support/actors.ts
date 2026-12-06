import { signToken } from '../../../../shared/src/tokens.ts';
import { environment } from './environment';

export type Actor =
  | { kind: 'customer'; name: string; signedIn: boolean }
  | { kind: 'support agent'; name: string }
  | { kind: 'internal service'; rights: string[] }
  | { kind: 'visitor' };

function slugOf(name: string): string {
  return name.toLowerCase();
}

export function customerEmail(name: string): string {
  return `${slugOf(name)}@demo-shop.test`;
}

export function customerIdOf(name: string): string {
  return `c-${slugOf(name)}`;
}

export function authorizationHeaderOf(actor: Actor): Record<string, string> {
  switch (actor.kind) {
    case 'visitor':
      return {};
    case 'customer':
      return actor.signedIn ? bearer(signToken({ kind: 'customer', sub: customerEmail(actor.name) }, environment.authSecret)) : {};
    case 'support agent':
      return bearer(signToken({ kind: 'support', sub: `${slugOf(actor.name)}@support.demo-shop.test` }, environment.authSecret));
    case 'internal service':
      return bearer(signToken({ kind: 'service', sub: 'internal-service', rights: actor.rights }, environment.authSecret));
  }
}

function bearer(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}
