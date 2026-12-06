import { REDACTED } from '@semantic-cucumber/system/internal';
import { describe, expect, it } from 'vitest';
import { MASKED_VALUE, maskedPartsOf } from '../../src/vocabulary/masked-value';

describe('a text the run wrote', () => {
  it('is cut around the mark the rule writes for a masked value', () => {
    expect(MASKED_VALUE).toBe(REDACTED);
    expect(maskedPartsOf(`{"email":"alice@demo-shop.test","password":"${REDACTED}"}`)).toEqual([
      { text: '{"email":"alice@demo-shop.test","password":"', masked: false },
      { text: REDACTED, masked: true },
      { text: '"}', masked: false },
    ]);
  });

  it('keeps each masked value apart, side by side and at both ends', () => {
    expect(maskedPartsOf(`${REDACTED}${REDACTED} and ${REDACTED}`).map((part) => part.masked)).toEqual([true, true, false, true]);
  });

  it('is one part when nothing is masked, and none when it is empty', () => {
    expect([maskedPartsOf('page=2&sort=price'), maskedPartsOf('')]).toEqual([[{ text: 'page=2&sort=price', masked: false }], []]);
  });
});
