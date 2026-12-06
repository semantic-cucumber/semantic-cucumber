import { signToken } from '../../../../shared/src/tokens.ts';
import { environment } from './environment';

export type Actor = { kind: 'customer' | 'warehouse operator'; name: string } | { kind: 'carrier'; presentsToken: boolean };

export function customerEmail(name: string): string {
  return `${name.toLowerCase()}@demo-shop.test`;
}

export function authorizationHeaderOf(actor: Actor): Record<string, string> {
  switch (actor.kind) {
    case 'carrier':
      return actor.presentsToken ? { Authorization: `Bearer ${environment.carrierWebhookToken}` } : {};
    case 'customer':
      return { Authorization: `Bearer ${signToken({ kind: 'customer', sub: customerEmail(actor.name) }, environment.authSecret)}` };
    case 'warehouse operator':
      return {
        Authorization: `Bearer ${signToken({ kind: 'warehouse', sub: `${actor.name.toLowerCase()}@staff.demo-shop.test` }, environment.authSecret)}`,
      };
  }
}

/** The token shipping presents to customers: an address request without it must not find its stub. */
export const SHIPPING_SERVICE_TOKEN = signToken({ kind: 'service', sub: 'shipping', rights: ['read-addresses'] }, environment.authSecret);
