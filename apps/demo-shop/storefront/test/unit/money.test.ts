import { describe, expect, it } from 'vitest';
import { formatPrice } from '../../common/src/money';

describe('a price written for a customer', () => {
  it('shows euros and two digits of cents', () => {
    expect(formatPrice(2450)).toBe('€24.50');
    expect(formatPrice(4800)).toBe('€48.00');
    expect(formatPrice(5)).toBe('€0.05');
  });

  it('keeps the sign of a refund', () => {
    expect(formatPrice(-1999)).toBe('-€19.99');
  });
});
