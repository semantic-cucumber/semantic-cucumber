import { describe, expect, it } from 'vitest';
import { proofOf, provesItself } from '../../../../src/entry-points/server/access/server-proof';

const CLAIM = { protocol: 1, port: 4242, version: '1.0.0' };
const PROOF = proofOf('the-token', 'the-challenge', CLAIM);

describe('the proof a server gives of being the one the user started', () => {
  it('is what the holder of the token answers to the challenge', () => {
    expect(provesItself('the-token', 'the-challenge', CLAIM, PROOF)).toBe(true);
  });

  it.each([
    ['another token', 'another-token', 'the-challenge', CLAIM],
    ['another challenge', 'the-token', 'another-challenge', CLAIM],
    ['another port', 'the-token', 'the-challenge', { ...CLAIM, port: 4243 }],
    ['another version', 'the-token', 'the-challenge', { ...CLAIM, version: '9.9.9' }],
    ['another protocol', 'the-token', 'the-challenge', { ...CLAIM, protocol: 2 }],
  ])('is refused for %s', (_, token, challenge, claim) => {
    expect(provesItself(token, challenge, claim, PROOF)).toBe(false);
  });

  it.each([undefined, null, 3, '', 'short'])('is refused when it is %j', (proof) => {
    expect(provesItself('the-token', 'the-challenge', CLAIM, proof)).toBe(false);
  });
});
