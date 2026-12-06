import { createHmac } from 'node:crypto';

// The shop signs its bearer tokens with a shared secret: the test signs them the same way.
const SECRET = process.env['AUTH_SECRET'] ?? 'demo-shop-secret';

export function tokenFor(email: string): string {
  const unsigned = `${base64Url({ alg: 'HS256', typ: 'JWT' })}.${base64Url({ kind: 'customer', sub: email })}`;
  return `${unsigned}.${createHmac('sha256', SECRET).update(unsigned).digest('base64url')}`;
}

function base64Url(value: object): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}
