import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { cartTotal, lineTotal, type CartLine } from '../../../../common/src/cart';
import { formatPrice } from '../../../../common/src/money';
import { productPhoto } from '../../../../common/src/visual';
import { CartStore } from '../cart.store';
import { PhotoDirective } from '../photo.directive';
import { CheckoutDialogComponent } from './checkout-dialog.component';
import { canCheckOut, OFFLINE_NOTICE } from '../../../../common/src/offline';
import { NetworkStatus } from '../network-status.service';

type Zone = 'cart' | 'later';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-cart',
  standalone: true,
  imports: [CheckoutDialogComponent, PhotoDirective, RouterLink],
  template: `
    <section data-testid="cart">
      <div class="page-head"><h2>Cart</h2></div>
      @if (cart.lines().length === 0 && cart.saved().length === 0) {
        <section class="card notice-empty">
          <p class="empty" data-testid="cart-empty">Your cart is empty.</p>
          <a class="cta" routerLink="/products">Find something you like</a>
        </section>
      } @else {
        <div class="cart-layout">
          <div class="cart-sections">
            <section class="cart-zone" data-testid="cart-zone" aria-labelledby="cart-zone-title" [class.drop-target]="dropTarget() === 'cart'"
              (dragover)="hover($event, 'cart')" (dragleave)="dropTarget.set(null)" (drop)="drop($event, 'cart')">
              <h3 id="cart-zone-title">Your cart @if (cart.lines().length > 0) {<span class="count">({{ cart.lines().length }})</span>}</h3>
              @if (cart.lines().length === 0) {
                <p class="empty-zone" data-testid="cart-empty">Your cart is empty. Drag an item here to buy it now.</p>
              } @else {
                <ul class="cart-lines">
                  @for (line of cart.lines(); track line.sku) {
                    <li data-testid="cart-line" draggable="true" [attr.aria-label]="line.name" (dragstart)="startDragging($event, line, 'cart')">
                      <span class="grip" aria-hidden="true">⠿</span>
                      <span class="thumb" [attr.data-initial]="line.name.charAt(0)" aria-hidden="true">@if (photo(line.image); as source) { <img class="product-photo" [src]="source" alt="" loading="lazy" /> }</span>
                      <span class="name">{{ line.name }}</span>
                      <div class="stepper">
                        <button type="button" [attr.aria-label]="'Decrease ' + line.name" (click)="cart.changeQuantity(line.sku, line.quantity - 1)">−</button>
                        <span class="quantity">{{ line.quantity }}</span>
                        <button type="button" [attr.aria-label]="'Increase ' + line.name" (click)="cart.changeQuantity(line.sku, line.quantity + 1)">+</button>
                      </div>
                      <span class="line-total">{{ total(line) }}</span>
                      <div class="line-actions">
                        <button type="button" class="link-button" [attr.aria-label]="'Save ' + line.name + ' for later'" (click)="cart.saveForLater(line.sku)">Save for later</button>
                        <button type="button" class="link-button" [attr.aria-label]="'Remove ' + line.name" (click)="cart.remove(line.sku)">Remove</button>
                      </div>
                    </li>
                  }
                </ul>
              }
            </section>
            <section class="cart-zone later" data-testid="later-zone" aria-labelledby="later-zone-title" [class.drop-target]="dropTarget() === 'later'"
              (dragover)="hover($event, 'later')" (dragleave)="dropTarget.set(null)" (drop)="drop($event, 'later')">
              <h3 id="later-zone-title">Maybe later @if (cart.saved().length > 0) {<span class="count">({{ cart.saved().length }})</span>}</h3>
              <p class="zone-hint">Not now? Drag an item here: it stays aside and does not count in the total.</p>
              @if (cart.saved().length > 0) {
                <ul class="cart-lines">
                  @for (line of cart.saved(); track line.sku) {
                    <li data-testid="saved-line" draggable="true" [attr.aria-label]="line.name" (dragstart)="startDragging($event, line, 'later')">
                      <span class="grip" aria-hidden="true">⠿</span>
                      <span class="thumb" [attr.data-initial]="line.name.charAt(0)" aria-hidden="true">@if (photo(line.image); as source) { <img class="product-photo" [src]="source" alt="" loading="lazy" /> }</span>
                      <span class="name">{{ line.name }}</span>
                      <span class="quantity-note">Qty {{ line.quantity }}</span>
                      <span class="line-total">{{ total(line) }}</span>
                      <div class="line-actions">
                        <button type="button" class="link-button" [attr.aria-label]="'Move ' + line.name + ' to cart'" (click)="cart.moveToCart(line.sku)">Move to cart</button>
                        <button type="button" class="link-button" [attr.aria-label]="'Remove ' + line.name + ' from maybe later'" (click)="cart.removeSaved(line.sku)">Remove</button>
                      </div>
                    </li>
                  }
                </ul>
              }
            </section>
          </div>
          <aside class="summary-card">
            <h3>Summary</h3>
            <p class="summary-row">Items <span data-testid="cart-subtotal">{{ subtotal() }}</span></p>
            <label class="option">
              <input type="checkbox" [checked]="cart.giftWrap()" (change)="cart.wrapAsGift($any($event.target).checked)" />
              <span>Gift wrapping<small>€4.00 per parcel, wrapped by hand with a card</small></span>
            </label>
            @if (cart.giftWrap()) {
              <p class="summary-row" data-testid="gift-wrap-cost">Gift wrapping <span class="cost">{{ giftWrap() }}</span></p>
            }
            <p class="note">Delivery is free from €50. Taxes included.</p>
            <p data-testid="cart-total">Total <span class="amount">{{ grandTotal() }}</span></p>
            @if (!network.online()) {
              <p class="offline-notice" role="status" data-testid="offline-notice">{{ offlineNotice }}</p>
            }
            <button type="button" class="primary" [disabled]="!canCheckOut()" (click)="checkingOut.set(true)">Check out</button>
          </aside>
        </div>
      }
      @if (checkingOut()) {
        <app-checkout-dialog (closed)="checkingOut.set(false)" />
      }
    </section>
  `,
})
export class CartComponent implements OnInit {
  readonly cart = inject(CartStore);
  readonly network = inject(NetworkStatus);
  readonly offlineNotice = OFFLINE_NOTICE;
  readonly checkingOut = signal(false);
  readonly dropTarget = signal<Zone | null>(null);
  private dragged: { sku: string; from: Zone } | null = null;

  ngOnInit(): void {
    this.cart.reload();
  }

  startDragging(event: DragEvent, line: CartLine, from: Zone): void {
    this.dragged = { sku: line.sku, from };
    event.dataTransfer?.setData('text/plain', line.sku);
  }

  hover(event: DragEvent, zone: Zone): void {
    event.preventDefault();
    this.dropTarget.set(zone);
  }

  drop(event: DragEvent, zone: Zone): void {
    event.preventDefault();
    this.dropTarget.set(null);
    const moving = this.dragged;
    this.dragged = null;
    if (moving === null || moving.from === zone) return;
    if (zone === 'later') this.cart.saveForLater(moving.sku);
    else this.cart.moveToCart(moving.sku);
  }

  photo(image: unknown): string | null {
    return productPhoto(image);
  }

  total(line: CartLine): string {
    return formatPrice(lineTotal(line));
  }

  canCheckOut(): boolean {
    return canCheckOut(this.cart.lines().length, this.network.online());
  }

  subtotal(): string {
    return formatPrice(cartTotal(this.cart.lines()));
  }

  giftWrap(): string {
    return formatPrice(this.cart.giftWrapCost());
  }

  grandTotal(): string {
    return formatPrice(this.cart.total());
  }
}
