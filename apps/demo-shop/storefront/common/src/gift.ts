import { cartTotal, type CartLine } from './cart';

/** orders takes one product per order and shipping makes one parcel per order: wrapping is paid per parcel. */
export const GIFT_WRAP_PER_PARCEL = 400;

export function giftWrapCost(lines: readonly CartLine[], wrapped: boolean): number {
  return wrapped ? GIFT_WRAP_PER_PARCEL * lines.length : 0;
}

export function totalWithGiftWrap(lines: readonly CartLine[], wrapped: boolean): number {
  return cartTotal(lines) + giftWrapCost(lines, wrapped);
}
