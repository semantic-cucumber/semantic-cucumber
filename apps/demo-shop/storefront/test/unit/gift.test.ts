import { afterEach, describe, expect, it, vi } from 'vitest';
import { giftWrapCost, totalWithGiftWrap } from '../../common/src/gift';
import { placeOrder } from '../../common/src/orders-api';

const lamp = { sku: 'desk-lamp', name: 'Desk lamp', price: 2400, quantity: 2 };
const chair = { sku: 'office-chair', name: 'Office chair', price: 15000, quantity: 1 };

describe('gift wrapping', () => {
  it('costs four euros per parcel, one parcel per line whatever its quantity', () => {
    expect(giftWrapCost([lamp, chair], true)).toBe(800);
  });

  it('costs nothing when it is not chosen', () => {
    expect(giftWrapCost([lamp, chair], false)).toBe(0);
  });

  it('adds to the total of the cart', () => {
    expect(totalWithGiftWrap([lamp, chair], true)).toBe(4800 + 15000 + 800);
    expect(totalWithGiftWrap([lamp, chair], false)).toBe(4800 + 15000);
  });
});

describe('an order sent to orders', () => {
  afterEach(() => vi.unstubAllGlobals());

  const sentBody = async (giftWrap?: boolean): Promise<unknown> => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ id: 'o-1', status: 'CONFIRMED' }), { headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetcher);
    await placeOrder('token', 'desk-lamp', 2, giftWrap);
    return JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body));
  };

  it('says it is to be gift-wrapped when it is', async () => {
    expect(await sentBody(true)).toEqual({ sku: 'desk-lamp', quantity: 2, giftWrap: true });
  });

  it('carries no gift field otherwise, as orders takes it today', async () => {
    expect(await sentBody(false)).toEqual({ sku: 'desk-lamp', quantity: 2 });
    expect(await sentBody()).toEqual({ sku: 'desk-lamp', quantity: 2 });
  });
});
