import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { orderStatusLabel } from '../../../../common/src/labels';
import { hideOrder, myOrders, type Order } from '../../../../common/src/orders-api';
import { Session } from '../session.service';
import { Toaster } from '../toaster.service';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-orders',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section data-testid="orders">
      <div class="page-head"><h2>Your orders</h2><p>Follow a parcel, or cancel an order that has not shipped.</p></div>
      @if (failed()) {
        <p role="alert" class="error" data-testid="orders-error">Your orders could not be loaded.</p>
      }
      <ul class="rows">
        @for (order of orders(); track order.id) {
          <li data-testid="order-row">
            <a class="id name" [routerLink]="['/orders', order.id]">{{ order.id }}</a>
            <span class="status">{{ label(order) }}</span>
            <button type="button" class="secondary" [attr.aria-label]="'Hide ' + order.id + ' from my history'" (click)="hide(order)">Hide</button>
          </li>
        } @empty {
          @if (!failed()) {
            <li class="empty">No order yet.</li>
          }
        }
      </ul>
    </section>
  `,
})
export class OrdersComponent implements OnInit {
  private readonly session = inject(Session);
  private readonly toaster = inject(Toaster);

  readonly orders = signal<readonly Order[]>([]);
  readonly failed = signal(false);

  async ngOnInit(): Promise<void> {
    const result = await myOrders(this.session.token());
    this.failed.set(!result.ok);
    this.orders.set(result.ok ? result.body : []);
  }

  async hide(order: Order): Promise<void> {
    const result = await hideOrder(this.session.token(), order.id);
    if (!result.ok) {
      this.toaster.error('The order could not be hidden');
      return;
    }
    this.orders.update((current) => current.filter((candidate) => candidate.id !== order.id));
    this.toaster.info('Order hidden from your history');
  }

  label(order: Order): string {
    return orderStatusLabel(order.status);
  }
}
