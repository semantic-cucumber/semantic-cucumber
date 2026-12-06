/** Who the token says is signed in: the claims customers signs, read without checking the signature. */
export interface SignedIn {
  readonly email: string;
  readonly kind: string;
}

export const SESSION_COOKIE = 'session';

interface TokenClaims {
  readonly kind?: unknown;
  readonly sub?: unknown;
  readonly exp?: unknown;
}

/**
 * The front cannot verify a token — only the services hold the secret. It reads the claims to decide what to
 * show; a forged token gets a menu, never data, since every service checks it again.
 */
export function signedInFrom(token: string, nowSeconds: number): SignedIn | null {
  const claims = claimsOf(token);
  if (claims === undefined || typeof claims.sub !== 'string' || typeof claims.kind !== 'string') return null;
  if (typeof claims.exp === 'number' && claims.exp <= nowSeconds) return null;
  return { email: claims.sub, kind: claims.kind };
}

export function isMerchandiser(signedIn: SignedIn | null): boolean {
  return signedIn?.kind === 'merchandiser';
}

/** The value of one cookie in a `document.cookie` string. */
export function cookieValue(cookies: string, name: string): string | null {
  const entry = cookies.split('; ').find((candidate) => candidate.startsWith(`${name}=`));
  return entry === undefined ? null : decodeURIComponent(entry.slice(name.length + 1));
}

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; path=/`;
}

export function expiredSessionCookie(): string {
  return `${SESSION_COOKIE}=; path=/; max-age=0`;
}

function claimsOf(token: string): TokenClaims | undefined {
  const payload = token.split('.')[1];
  if (payload === undefined) return undefined;
  try {
    const claims: unknown = JSON.parse(decodeBase64Url(payload));
    return typeof claims === 'object' && claims !== null ? (claims as TokenClaims) : undefined;
  } catch {
    return undefined;
  }
}

function decodeBase64Url(text: string): string {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
