import { describe, expect, it } from 'vitest';
import { cookieValue, isMerchandiser, signedInFrom } from '../../common/src/session';

function tokenWith(claims: object): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}.signature`;
}

describe('the session read from a token', () => {
  it('names the signed-in person and what they are', () => {
    expect(signedInFrom(tokenWith({ kind: 'customer', sub: 'alice@demo-shop.test' }), 1000)).toEqual({
      email: 'alice@demo-shop.test',
      kind: 'customer',
    });
  });

  it('reads accented names the way they were signed', () => {
    expect(signedInFrom(tokenWith({ kind: 'customer', sub: 'chloé@demo-shop.test' }), 1000)?.email).toBe('chloé@demo-shop.test');
  });

  it('is no session once the token is past its expiry', () => {
    expect(signedInFrom(tokenWith({ kind: 'customer', sub: 'alice@demo-shop.test', exp: 1000 }), 1000)).toBeNull();
  });

  it('still holds before the expiry', () => {
    expect(signedInFrom(tokenWith({ kind: 'customer', sub: 'alice@demo-shop.test', exp: 1001 }), 1000)).not.toBeNull();
  });

  it('is no session when the token cannot be read', () => {
    expect(signedInFrom('not-a-token', 1000)).toBeNull();
    expect(signedInFrom('a.%%%.c', 1000)).toBeNull();
    expect(signedInFrom(tokenWith({ kind: 'customer' }), 1000)).toBeNull();
  });

  it('opens catalog management to merchandisers only', () => {
    expect(isMerchandiser({ email: 'm@demo-shop.test', kind: 'merchandiser' })).toBe(true);
    expect(isMerchandiser({ email: 'a@demo-shop.test', kind: 'customer' })).toBe(false);
    expect(isMerchandiser(null)).toBe(false);
  });
});

describe('a cookie read from the document', () => {
  it('finds the named cookie among the others, decoded', () => {
    expect(cookieValue('theme=dark; session=a%20b; other=1', 'session')).toBe('a b');
  });

  it('is null when the cookie is absent', () => {
    expect(cookieValue('theme=dark', 'session')).toBeNull();
    expect(cookieValue('', 'session')).toBeNull();
  });
});
