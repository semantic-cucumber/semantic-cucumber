import { describe, expect, it } from 'vitest';
import { deliveryPromise } from '../../common/src/delivery-promise';

const at = (time: string) => new Date(`2026-11-04T${time}:00`);

describe('the delivery a product page promises', () => {
  it('counts the time left before 2 p.m. for a delivery tomorrow', () => {
    expect(deliveryPromise(at('11:12'))).toBe('Order within 2 h 48 min for delivery tomorrow');
  });

  it('says only the minutes in the last hour, only the hours on the hour', () => {
    expect(deliveryPromise(at('13:15'))).toBe('Order within 45 min for delivery tomorrow');
    expect(deliveryPromise(at('11:00'))).toBe('Order within 3 h for delivery tomorrow');
  });

  it('promises two days from 2 p.m. on', () => {
    expect(deliveryPromise(at('14:00'))).toBe('Order now for delivery in 2 days');
    expect(deliveryPromise(at('22:30'))).toBe('Order now for delivery in 2 days');
  });
});
