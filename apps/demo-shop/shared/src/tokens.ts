import { createHmac, timingSafeEqual } from 'node:crypto';

export type Claims =
  | { readonly kind: 'customer'; readonly sub: string }
  | { readonly kind: 'support'; readonly sub: string }
  | { readonly kind: 'merchandiser'; readonly sub: string }
  | { readonly kind: 'warehouse'; readonly sub: string }
  | { readonly kind: 'service'; readonly sub: string; readonly rights: readonly string[] };

const HEADER = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));

// A compact HS256 JWT: the smallest real bearer token, so the bench exercises
// authentication without an identity provider.
export function signToken(claims: Claims, secret: string): string {
  const unsigned = `${HEADER}.${base64Url(JSON.stringify(claims))}`;
  return `${unsigned}.${signature(unsigned, secret)}`;
}

export function verifyToken(token: string, secret: string): Claims | undefined {
  const [header, payload, signed] = token.split('.');
  if (header !== HEADER || payload === undefined || signed === undefined) return undefined;
  if (!sameSignature(signed, signature(`${header}.${payload}`, secret))) return undefined;

  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Claims;
  } catch {
    return undefined;
  }
}

/** The claims of a `Bearer` authorization header, or undefined when absent or forged. */
export function claimsOf(authorization: string | undefined, secret: string): Claims | undefined {
  if (authorization === undefined || !authorization.startsWith('Bearer ')) return undefined;
  return verifyToken(authorization.slice('Bearer '.length), secret);
}

function signature(unsigned: string, secret: string): string {
  return createHmac('sha256', secret).update(unsigned).digest('base64url');
}

function sameSignature(received: string, expected: string): boolean {
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function base64Url(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64url');
}
