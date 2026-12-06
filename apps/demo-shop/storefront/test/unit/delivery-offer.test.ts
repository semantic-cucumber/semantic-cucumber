import { describe, expect, it } from 'vitest';
import { deliveryOfferClosed, deliveryOfferClosedCookie } from '../../common/src/delivery-offer';

describe('the delivery offer a visitor closed', () => {
  it('is shown to a visitor who never closed it', () => {
    expect(deliveryOfferClosed('')).toBe(false);
    expect(deliveryOfferClosed('session=abc')).toBe(false);
  });

  it('stays closed for a visitor whose browser remembers closing it', () => {
    expect(deliveryOfferClosed('session=abc; delivery-offer=closed')).toBe(true);
  });

  it('is remembered for a year, on every page of the shop', () => {
    expect(deliveryOfferClosedCookie()).toBe('delivery-offer=closed; path=/; max-age=31536000');
  });
});
