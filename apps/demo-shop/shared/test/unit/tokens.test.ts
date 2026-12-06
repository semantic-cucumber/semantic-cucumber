import { describe, expect, it } from 'vitest';

import { claimsOf, signToken, verifyToken, type Claims } from '../../src/tokens.ts';

const customer: Claims = { kind: 'customer', sub: 'alice@demo-shop.test' };
const service: Claims = { kind: 'service', sub: 'orders', rights: ['reserve'] };

describe('signing and verifying a token', () => {
  it('gives back the claims of a token signed with the same secret', () => {
    expect(verifyToken(signToken(service, 'secret'), 'secret')).toEqual(service);
  });

  it('rejects a token signed with another secret', () => {
    expect(verifyToken(signToken(customer, 'other'), 'secret')).toBeUndefined();
  });

  it('rejects a token whose claims were tampered with', () => {
    const [header, , signed] = signToken(customer, 'secret').split('.');
    const forged = Buffer.from(JSON.stringify({ kind: 'customer', sub: 'mallory@x.io' })).toString('base64url');

    expect(verifyToken(`${header}.${forged}.${signed}`, 'secret')).toBeUndefined();
  });

  it('rejects something that is not a token', () => {
    expect(verifyToken('not-a-token', 'secret')).toBeUndefined();
  });
});

describe('reading the claims of an authorization header', () => {
  it('reads a bearer token', () => {
    expect(claimsOf(`Bearer ${signToken(customer, 'secret')}`, 'secret')).toEqual(customer);
  });

  it.each([
    ['a missing header', undefined],
    ['another scheme', `Basic ${signToken(customer, 'secret')}`],
  ])('has no claims for %s', (_label, header) => {
    expect(claimsOf(header, 'secret')).toBeUndefined();
  });
});
