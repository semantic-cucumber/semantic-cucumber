import { describe, expect, it } from 'vitest';
import { centsOf } from '../integration/steps/euros';

describe('a price written in a phrase', () => {
  it('becomes the cents a service carries', () => {
    expect(centsOf('24.00')).toBe(2400);
    expect(centsOf('89.90')).toBe(8990);
    expect(centsOf('0.29')).toBe(29);
  });
});
