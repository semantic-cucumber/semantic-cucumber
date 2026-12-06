import { signal } from './core';
import { addToCart, CART_KEY, cartItemOf, changeQuantity, moveLine, readCart, removeFromCart, SAVED_FOR_LATER_KEY, writeCart, type CartLine } from '../../common/src/cart';
import type { Product } from '../../common/src/catalog-api';

const stored = (key: string): CartLine[] => readCart(localStorage.getItem(key));

/** The cart and what is set aside, kept in localStorage: read again when a screen opens, since a returning customer brings their own. */
export const cartStore = {
  lines: signal<readonly CartLine[]>(stored(CART_KEY)),
  saved: signal<readonly CartLine[]>(stored(SAVED_FOR_LATER_KEY)),
  // A choice for this checkout only: a returning customer chooses again.
  giftWrap: signal(false),

  reload(): void {
    this.lines.set(stored(CART_KEY));
    this.saved.set(stored(SAVED_FOR_LATER_KEY));
  },

  add(product: Product): void {
    this.save(addToCart(stored(CART_KEY), cartItemOf(product)));
  },

  changeQuantity(sku: string, quantity: number): void {
    this.save(changeQuantity(this.lines.get(), sku, quantity));
  },

  remove(sku: string): void {
    this.save(removeFromCart(this.lines.get(), sku));
  },

  removeSaved(sku: string): void {
    this.keepAside(removeFromCart(this.saved.get(), sku));
  },

  saveForLater(sku: string): void {
    const { from, to } = moveLine(this.lines.get(), this.saved.get(), sku);
    this.keepAside(to);
    this.save(from);
  },

  moveToCart(sku: string): void {
    const { from, to } = moveLine(this.saved.get(), this.lines.get(), sku);
    this.save(to);
    this.keepAside(from);
  },

  save(lines: readonly CartLine[]): void {
    localStorage.setItem(CART_KEY, writeCart(lines));
    this.lines.set(lines);
  },

  keepAside(lines: readonly CartLine[]): void {
    localStorage.setItem(SAVED_FOR_LATER_KEY, writeCart(lines));
    this.saved.set(lines);
  },
};
