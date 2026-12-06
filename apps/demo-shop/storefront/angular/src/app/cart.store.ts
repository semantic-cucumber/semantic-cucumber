import { Injectable, computed, signal } from '@angular/core';
import { addToCart, CART_KEY, cartItemOf, changeQuantity, moveLine, readCart, removeFromCart, SAVED_FOR_LATER_KEY, writeCart, type CartLine } from '../../../common/src/cart';
import type { Product } from '../../../common/src/catalog-api';
import { giftWrapCost, totalWithGiftWrap } from '../../../common/src/gift';

const stored = (key: string): CartLine[] => readCart(localStorage.getItem(key));

/** The cart and what is set aside, kept in localStorage: read again when a screen opens, since a returning customer brings their own. */
@Injectable({ providedIn: 'root' })
export class CartStore {
  private readonly current = signal<readonly CartLine[]>(stored(CART_KEY));
  private readonly aside = signal<readonly CartLine[]>(stored(SAVED_FOR_LATER_KEY));
  // A choice for this checkout only: a returning customer chooses again.
  private readonly wrapped = signal(false);

  readonly lines = this.current.asReadonly();
  readonly saved = this.aside.asReadonly();
  readonly giftWrap = this.wrapped.asReadonly();
  readonly giftWrapCost = computed(() => giftWrapCost(this.current(), this.wrapped()));
  readonly total = computed(() => totalWithGiftWrap(this.current(), this.wrapped()));

  reload(): void {
    this.current.set(stored(CART_KEY));
    this.aside.set(stored(SAVED_FOR_LATER_KEY));
  }

  add(product: Product): void {
    this.save(addToCart(stored(CART_KEY), cartItemOf(product)));
  }

  changeQuantity(sku: string, quantity: number): void {
    this.save(changeQuantity(this.current(), sku, quantity));
  }

  remove(sku: string): void {
    this.save(removeFromCart(this.current(), sku));
  }

  removeSaved(sku: string): void {
    this.keepAside(removeFromCart(this.aside(), sku));
  }

  saveForLater(sku: string): void {
    const { from, to } = moveLine(this.current(), this.aside(), sku);
    this.keepAside(to);
    this.save(from);
  }

  moveToCart(sku: string): void {
    const { from, to } = moveLine(this.aside(), this.current(), sku);
    this.save(to);
    this.keepAside(from);
  }

  wrapAsGift(wrapped: boolean): void {
    this.wrapped.set(wrapped);
  }

  private save(lines: readonly CartLine[]): void {
    localStorage.setItem(CART_KEY, writeCart(lines));
    this.current.set(lines);
  }

  private keepAside(lines: readonly CartLine[]): void {
    localStorage.setItem(SAVED_FOR_LATER_KEY, writeCart(lines));
    this.aside.set(lines);
  }
}
