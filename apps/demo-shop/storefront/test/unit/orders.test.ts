import { describe, expect, it } from 'vitest';
import { isCancellable, type Order } from '../../common/src/orders-api';
import { NOT_SHIPPED_YET, orderStatusLabel, shipmentStatusLabel } from '../../common/src/labels';
import { defaultAddressOf, formatAddress, withDefault, type Profile } from '../../common/src/customers-api';

const order = (status: Order['status']): Order => ({ id: 'o-1', sku: 'desk-lamp', quantity: 1, unitPrice: 2400, status });

describe('an order', () => {
  it('may be cancelled until it is cancelled or refunded', () => {
    expect(isCancellable(order('PLACED'))).toBe(true);
    expect(isCancellable(order('CONFIRMED'))).toBe(true);
    expect(isCancellable(order('AWAITING_STOCK'))).toBe(true);
    expect(isCancellable(order('CANCELLED'))).toBe(false);
    expect(isCancellable(order('REFUNDED'))).toBe(false);
  });

  it('shows its status and its parcel in words', () => {
    expect(orderStatusLabel('AWAITING_STOCK')).toBe('Awaiting stock');
    expect(shipmentStatusLabel('HANDED_OVER')).toBe('Handed over to the carrier');
    expect(NOT_SHIPPED_YET).toBe('Not shipped yet');
  });
});

describe('the delivery address', () => {
  const address = (id: string, preference: 'DEFAULT' | 'OTHER') => ({ id, line: '12 rue des Lilas', postalCode: '75011', city: 'Paris', preference });
  const profile = (addresses: Profile['addresses']): Profile => ({ id: 'c-alice', email: 'alice@demo-shop.test', name: 'Alice', addresses });

  it('is the default one', () => {
    expect(defaultAddressOf(profile([address('a-1', 'OTHER'), address('a-2', 'DEFAULT')]))?.id).toBe('a-2');
  });

  it('is missing when no address is the default', () => {
    expect(defaultAddressOf(profile([address('a-1', 'OTHER')]))).toBeNull();
  });

  it('reads on one line', () => {
    expect(formatAddress(address('a-1', 'DEFAULT'))).toBe('12 rue des Lilas, 75011 Paris');
  });
});

describe('choosing the default address', () => {
  const address = (id: string, preference: 'DEFAULT' | 'OTHER') => ({ id, line: 'l', postalCode: '75011', city: 'Paris', preference });

  it('makes the chosen one the default and every other one an other', () => {
    expect(withDefault([address('a-1', 'DEFAULT'), address('a-2', 'OTHER')], 'a-2').map((found) => found.preference)).toEqual(['OTHER', 'DEFAULT']);
  });
});
