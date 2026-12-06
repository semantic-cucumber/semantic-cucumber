import { describe, expect, it } from 'vitest';
import { immediately, isImmediately } from '../../src/combinators/immediately';
import { isThroughout, throughout } from '../../src/combinators/throughout';
import { isWithin, within } from '../../src/combinators/within';

// Read once, at the instant of the Then: the budget of an absence whose effect would already be there.
describe('immediately', () => {
  it('is recognised, and taken neither for a window nor for step options', () => {
    expect(isImmediately(immediately())).toBe(true);
    expect(isImmediately(within('1s'))).toBe(false);
    expect(isImmediately(throughout('1s'))).toBe(false);
    expect(isImmediately({ timeout: 5_000 })).toBe(false);
    expect(isImmediately(undefined)).toBe(false);
  });

  it('is neither a within nor a throughout', () => {
    expect(isWithin(immediately())).toBe(false);
    expect(isThroughout(immediately())).toBe(false);
  });
});
