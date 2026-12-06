import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 32;

/** `scrypt$<salt>$<hash>`: the salt travels with the hash, so verifying needs nothing else. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('base64url');
  return `scrypt$${salt}$${derive(password, salt)}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || salt === undefined || hash === undefined) return false;

  const expected = Buffer.from(hash);
  const received = Buffer.from(derive(password, salt));
  return expected.length === received.length && timingSafeEqual(expected, received);
}

function derive(password: string, salt: string): string {
  return scryptSync(password, salt, KEY_LENGTH).toString('base64url');
}
