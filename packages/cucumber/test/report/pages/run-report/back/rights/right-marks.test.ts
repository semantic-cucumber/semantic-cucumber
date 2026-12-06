import { describe, expect, it } from 'vitest';

import { markGlyph, refusalCauseKey, rightMark, unprovenSaidOf } from '../../../../../../src/report/pages/run-report/back/rights/right-marks';

describe('the marks of the rights matrix', () => {
  it('tell a refusal of authentication from a refusal of authorization', () => {
    expect(rightMark({ grant: 'refused', reason: 'auth' })).toBe('unauthenticated');
    expect(rightMark({ grant: 'refused', reason: null })).toBe('forbidden');
    expect(markGlyph('unauthenticated')).not.toBe(markGlyph('forbidden'));
  });

  it('give an inconclusive answer its own mark, apart from an unmeasured effect', () => {
    expect(markGlyph(rightMark({ grant: 'inconclusive', reason: null }))).not.toBe(markGlyph('unmeasured'));
  });

  it('read an actor no scenario plays as unknown', () => {
    expect(rightMark(undefined)).toBe('unknown');
  });

  it('name the cause of an authorization refusal when the context tells it', () => {
    expect(refusalCauseKey({ grant: 'refused', reason: 'role' })).toBe('rights.cause.role');
    expect(refusalCauseKey({ grant: 'refused', reason: 'scope' })).toBe('rights.cause.scope');
    expect(refusalCauseKey({ grant: 'refused', reason: null })).toBeNull();
    expect(refusalCauseKey({ grant: 'refused', reason: 'auth' })).toBeNull();
  });

  it('bear on a right no run proved the mark and the cause it expects, and say why it is not proven', () => {
    const unproven = { grant: 'unproven', reason: null, expected: { grant: 'refused', reason: 'role' }, unproven: 'failed' } as const;

    expect(rightMark(unproven)).toBe('forbidden');
    expect(refusalCauseKey(unproven)).toBe('rights.cause.role');
    expect(unprovenSaidOf(unproven)).toEqual({ key: 'rights.unproven.failed', params: { grant: { key: 'grant.forbidden' } } });
    expect(unprovenSaidOf({ grant: 'allowed', reason: null })).toBeUndefined();
  });
});
