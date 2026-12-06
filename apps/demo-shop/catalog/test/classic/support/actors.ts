import { signToken } from '../../../../shared/src/tokens.ts';
import { environment } from './environment';

export type Actor = { kind: 'customer' | 'merchandiser'; name: string } | { kind: 'visitor' };

export function authorizationHeaderOf(actor: Actor): Record<string, string> {
  if (actor.kind === 'visitor') return {};
  const email = actor.kind === 'customer' ? `${actor.name.toLowerCase()}@demo-shop.test` : `${actor.name.toLowerCase()}@staff.demo-shop.test`;
  return { Authorization: `Bearer ${signToken({ kind: actor.kind, sub: email }, environment.authSecret)}` };
}
