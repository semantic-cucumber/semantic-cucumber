import { ChangeDetectionStrategy, Component, HostListener, inject, OnInit, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { lineTotal } from '../../../../common/src/cart';
import { checkoutFailureMessage, placeEachLine } from '../../../../common/src/checkout';
import { defaultAddressOf, formatAddress, myProfile } from '../../../../common/src/customers-api';
import { giftWrapCost } from '../../../../common/src/gift';
import { formatPrice } from '../../../../common/src/money';
import { placeOrder } from '../../../../common/src/orders-api';
import { CartStore } from '../cart.store';
import { Session } from '../session.service';
import { Toaster } from '../toaster.service';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-checkout-dialog',
  standalone: true,
  template: `
    <div class="backdrop">
      <div role="dialog" aria-modal="true" aria-labelledby="checkout-title" class="dialog">
        <h3 id="checkout-title">Place your order</h3>
        <ul class="summary">
          @for (line of cart.lines(); track line.sku) {
            <li>{{ line.quantity }} × {{ line.name }} — {{ total(line) }}</li>
          }
          @if (wrapped) {
            <li>Gift wrapping — {{ giftWrap() }}</li>
          }
        </ul>
        <p data-testid="checkout-address">{{ address() }}</p>
        <div class="actions">
          <button type="button" class="primary" [disabled]="placing()" (click)="place()">Place the order</button>
          <button type="button" class="secondary" (click)="closed.emit()">Cancel</button>
        </div>
      </div>
    </div>
  `,
})
export class CheckoutDialogComponent implements OnInit {
  readonly cart = inject(CartStore);
  private readonly session = inject(Session);
  private readonly toaster = inject(Toaster);
  private readonly router = inject(Router);

  readonly closed = output<void>();
  readonly address = signal('Looking up your delivery address…');
  readonly placing = signal(false);
  readonly wrapped = this.cart.giftWrap();

  async ngOnInit(): Promise<void> {
    const profile = await myProfile(this.session.token());
    if (!profile.ok) {
      this.address.set('Your delivery address could not be read.');
      return;
    }
    const address = defaultAddressOf(profile.body);
    this.address.set(address === null ? 'No default address: add one in your account.' : `Delivered to ${formatAddress(address)}`);
  }

  @HostListener('document:keydown.escape')
  close(): void {
    this.closed.emit();
  }

  async place(): Promise<void> {
    this.placing.set(true);
    const outcome = await placeEachLine(this.cart.lines(), (sku, quantity) => placeOrder(this.session.token(), sku, quantity, this.wrapped));
    outcome.placed.forEach(({ line }) => this.cart.remove(line.sku));
    this.placing.set(false);
    if (outcome.failure !== undefined) {
      this.toaster.error(checkoutFailureMessage(outcome.failure));
      return;
    }
    this.cart.wrapAsGift(false);
    this.toaster.success('Order placed');
    this.closed.emit();
    const only = outcome.placed.length === 1 ? outcome.placed[0]!.order.id : null;
    await this.router.navigateByUrl(only === null ? '/orders' : `/orders/${encodeURIComponent(only)}`);
  }

  giftWrap(): string {
    return formatPrice(giftWrapCost(this.cart.lines(), this.wrapped));
  }

  total(line: Parameters<typeof lineTotal>[0]): string {
    return formatPrice(lineTotal(line));
  }
}
