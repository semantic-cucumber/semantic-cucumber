import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import type { Product } from '../../../../common/src/catalog-api';
import { cancelStockAlert, createStockAlert, isEmailAddress } from '../../../../common/src/notifications-api';
import { Session } from '../session.service';
import { Toaster } from '../toaster.service';

/** The box of a product out of stock: leave an e-mail, be told the day it is back, change one's mind. */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'section[data-testid=back-in-stock]',
  standalone: true,
  host: { class: 'back-in-stock', 'aria-labelledby': 'back-in-stock-title' },
  template: `
    @if (alert(); as set) {
      <div class="notify-done" data-testid="alert-set">
        <h3 id="back-in-stock-title">✓ You're on the list</h3>
        <p>We'll write to <b class="email">{{ set.email }}</b> as soon as {{ product().name }} is back.</p>
        <button type="button" class="link-button" (click)="cancel(set.id)">Cancel the alert</button>
      </div>
    } @else {
      <form class="notify-form" novalidate (submit)="$event.preventDefault(); notify(email.value, deals.checked)">
        <h3 id="back-in-stock-title">Notify me when it's back in stock</h3>
        <p class="notify-hint">We send one e-mail, the day it is available again.</p>
        <div class="field">
          <label for="alert-email">E-mail</label>
          <div class="notify-row">
            <input
              id="alert-email"
              type="email"
              autocomplete="email"
              [value]="typed()"
              [attr.aria-invalid]="invalid() ? 'true' : null"
              [attr.aria-errormessage]="invalid() ? 'alert-error' : null"
              #email
            />
            <button type="submit" class="secondary" [disabled]="sending()">Notify me</button>
          </div>
        </div>
        <div>
          @if (invalid()) {
            <p id="alert-error" role="alert" class="error" data-testid="alert-error">Enter a valid e-mail address</p>
          }
        </div>
        <label class="consent" for="alert-deals"><input id="alert-deals" type="checkbox" #deals /> Also tell me about deals in this category</label>
      </form>
    }
  `,
})
export class StockAlertComponent {
  private readonly session = inject(Session);
  private readonly toaster = inject(Toaster);

  readonly product = input.required<Product>();
  readonly typed = signal(this.session.signedIn()?.email ?? '');
  readonly invalid = signal(false);
  readonly sending = signal(false);
  readonly alert = signal<{ id: string; email: string } | null>(null);

  async notify(typed: string, categoryDeals: boolean): Promise<void> {
    const email = typed.trim();
    this.typed.set(email);
    this.invalid.set(!isEmailAddress(email));
    if (this.invalid()) return;
    this.sending.set(true);
    const result = await createStockAlert(this.session.token(), { sku: this.product().sku, email, categoryDeals });
    this.sending.set(false);
    if (!result.ok) {
      this.toaster.error('The alert could not be set, try again');
      return;
    }
    this.alert.set({ id: result.body.id, email });
  }

  async cancel(alertId: string): Promise<void> {
    const result = await cancelStockAlert(this.session.token(), alertId);
    if (!result.ok) {
      this.toaster.error('The alert could not be cancelled, try again');
      return;
    }
    this.alert.set(null);
  }
}
