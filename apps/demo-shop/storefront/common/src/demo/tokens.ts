import type { DemoAccount, DemoDatabase } from './database';

// The front reads the claims and never the signature: the demo signs nothing, it has no secret to keep.
export function tokenFor(account: DemoAccount): string {
  return `demo.${encodeBase64Url(JSON.stringify({ kind: account.kind, sub: account.email }))}.unsigned`;
}

/** The account a token names, or null when it names none that is still open. */
export function accountOf(database: DemoDatabase, token: string | null): DemoAccount | null {
  if (token === null) return null;
  const payload = token.split('.')[1];
  if (payload === undefined) return null;
  try {
    const claims = JSON.parse(decodeBase64Url(payload)) as { sub?: unknown };
    return database.accounts.find((account) => account.email === claims.sub) ?? null;
  } catch {
    return null;
  }
}

function encodeBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(text: string): string {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
