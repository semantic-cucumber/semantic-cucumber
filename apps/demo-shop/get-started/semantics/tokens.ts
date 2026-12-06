import { signToken } from '../../shared/src/tokens';

// The page leaves token issuing to the reader: demo-shop signs its bearer tokens with a shared secret.
export function tokenFor(email: string): string {
  return signToken({ kind: 'customer', sub: email }, process.env['AUTH_SECRET'] ?? 'demo-shop-secret');
}
