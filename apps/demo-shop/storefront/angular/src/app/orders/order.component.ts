import { ChangeDetectionStrategy, Component, computed, HostListener, inject, input, OnInit, signal } from '@angular/core';
import { NOT_SHIPPED_YET, orderStatusLabel, shipmentStatusLabel } from '../../../../common/src/labels';
import { parcelNewsText } from '../../../../common/src/live';
import { productBySku } from '../../../../common/src/catalog-api';
import { orderedItem, type OrderedItem } from '../../../../common/src/order-item';
import { productPhoto, visualVariant } from '../../../../common/src/visual';
import { PhotoDirective } from '../photo.directive';
import { RouterLink } from '@angular/router';
import { cancelOrder, isCancellable, orderById, type Order } from '../../../../common/src/orders-api';
import { shipmentOf, type Shipment } from '../../../../common/src/shipping-api';
import { LiveTracking } from '../live-tracking.service';
import { Session } from '../session.service';
import { Toaster } from '../toaster.service';

const NOT_CANCELLABLE = 409;

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-order',
  standalone: true,
  imports: [PhotoDirective, RouterLink],
  template: `
    @if (order(); as shown) {
      <section class="card" data-testid="order">
        <div class="order-head">
          <h2>Order <span class="id">{{ shown.id }}</span></h2>
          <span class="status">{{ statusLabel(shown) }}</span>
        </div>
        @if (item(); as bought) {
          <div class="order-item" data-testid="order-item">
            @if (bought.page; as page) {
              <a class="photo-link" [routerLink]="page" tabindex="-1" aria-hidden="true"><div class="visual" [attr.data-category]="bought.category" [attr.data-variant]="variant(shown)">@if (photo(bought.photo); as source) { <img class="product-photo" [src]="source" alt="" loading="lazy" /> }</div></a>
            } @else {
              <div class="visual" [attr.data-category]="bought.category" [attr.data-variant]="variant(shown)"></div>
            }
            <div class="order-item-text">
              @if (bought.page; as page) {
                <a class="name" [routerLink]="page">{{ bought.name }}</a>
              } @else {
                <span class="name">{{ bought.name }}</span>
              }
              <p class="amount">{{ bought.amount }}</p>
            </div>
          </div>
        }
        @if (cancellable()) {
          <button type="button" class="secondary" (click)="confirming.set(true)">Cancel this order</button>
        }
      </section>
      <section class="card" data-testid="shipment">
        <h3>Delivery</h3>
        <p><span class="status">{{ shipmentLabel() }}</span>
          @if (tracking(); as number) { — tracking <span class="tracking">{{ number }}</span> }
        </p>
        <ul class="tracking-events">
          @for (text of events(); track $index) {
            <li data-testid="tracking-event">{{ text }}</li>
          }
        </ul>
        @if (followed()) {
          <button type="button" class="secondary" (click)="stopFollowing()">Stop following this parcel</button>
        } @else {
          <p class="muted" data-testid="parcel-muted">You will no longer be told about this parcel</p>
        }
      </section>
      @if (confirming()) {
        <div class="backdrop">
          <div role="dialog" aria-modal="true" aria-labelledby="cancel-title" class="dialog">
            <h3 id="cancel-title">Cancel this order?</h3>
            <p>The stock is released and the payment refunded.</p>
            <div class="actions">
              <button type="button" class="primary" (click)="cancel()">Yes, cancel it</button>
              <button type="button" class="secondary" (click)="confirming.set(false)">Keep it</button>
            </div>
          </div>
        </div>
      }
    }
    @if (failed()) {
      <p role="alert" class="error" data-testid="order-error">The order could not be loaded.</p>
    }
  `,
})
export class OrderComponent implements OnInit {
  private readonly session = inject(Session);
  private readonly toaster = inject(Toaster);
  private readonly live = inject(LiveTracking);

  readonly orderId = input.required<string>();
  readonly order = signal<Order | null>(null);
  readonly shipment = signal<Shipment | null>(null);
  readonly failed = signal(false);
  readonly confirming = signal(false);
  readonly item = signal<OrderedItem | null>(null);
  readonly followed = signal(true);

  private readonly news = computed(() => this.live.news().filter((news) => news.orderId === this.orderId()));
  readonly events = computed(() => this.news().map(parcelNewsText));
  readonly cancellable = computed(() => {
    const order = this.order();
    return order !== null && isCancellable(order);
  });
  readonly shipmentLabel = computed(() => {
    const latest = this.news().at(-1);
    if (latest !== undefined) return shipmentStatusLabel(latest.kind === 'shipped' ? 'HANDED_OVER' : 'DELIVERED');
    const shipment = this.shipment();
    return shipment === null ? NOT_SHIPPED_YET : shipmentStatusLabel(shipment.status);
  });
  readonly tracking = computed(() => {
    const shipped = this.news().find((news) => news.kind === 'shipped');
    return shipped?.kind === 'shipped' ? shipped.trackingNumber : (this.shipment()?.trackingNumber ?? null);
  });

  async ngOnInit(): Promise<void> {
    const token = this.session.token();
    this.live.connect(token);
    this.followed.set(!this.live.isMuted(this.orderId()));
    const [order, shipment] = await Promise.all([orderById(token, this.orderId()), shipmentOf(token, this.orderId())]);
    this.failed.set(!order.ok);
    this.order.set(order.ok ? order.body : null);
    this.shipment.set(shipment.ok ? shipment.body : null);
    if (!order.ok) return;
    const product = await productBySku(order.body.sku);
    this.item.set(orderedItem(order.body, product.ok ? product.body : null));
  }

  stopFollowing(): void {
    this.live.mute(this.orderId());
    this.followed.set(false);
  }

  @HostListener('document:keydown.escape')
  dismiss(): void {
    this.confirming.set(false);
  }

  async cancel(): Promise<void> {
    const result = await cancelOrder(this.session.token(), this.orderId());
    this.confirming.set(false);
    if (!result.ok) {
      this.toaster.error(result.status === NOT_CANCELLABLE ? 'This order can no longer be cancelled' : 'The order could not be cancelled, try again');
      return;
    }
    this.order.update((order) => (order === null ? null : { ...order, status: result.body.status }));
    this.toaster.success('Order cancelled');
  }

  statusLabel(order: Order): string {
    return orderStatusLabel(order.status);
  }

  photo(image: unknown): string | null {
    return productPhoto(image);
  }

  variant(order: Order): number {
    return visualVariant(order.sku);
  }
}
