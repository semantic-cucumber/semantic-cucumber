import { ChangeDetectionStrategy, Component, inject, input, OnChanges, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { productBySku, productsIn, relatedProducts, type Product } from '../../../../common/src/catalog-api';
import { formatPrice } from '../../../../common/src/money';
import { StockAlertComponent } from './stock-alert.component';
import { ReviewsComponent } from './reviews.component';
import { StarsComponent } from './stars.component';
import { GalleryComponent } from './gallery.component';
import { RelatedComponent } from './related.component';
import { productReviews, ratingSummary, reviewCountLabel, type ProductReviews } from '../../../../common/src/reviews-api';
import { availabilityOf, outOfStockNotice, stockOf, type Availability } from '../../../../common/src/inventory-api';
import { rememberViewed } from '../../../../common/src/recently-viewed';
import { deliveryPromise } from '../../../../common/src/delivery-promise';
import { CartStore } from '../cart.store';
import { Toaster } from '../toaster.service';

const NOT_ON_SALE = 404;

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-product',
  standalone: true,
  imports: [GalleryComponent, RelatedComponent, ReviewsComponent, RouterLink, StarsComponent, StockAlertComponent],
  template: `
    @if (product(); as shown) {
      <section class="product-page" data-testid="product">
        <div class="gallery" [product]="shown" [inStock]="availability().inStock"></div>
        <div>
        <a class="back" routerLink="/products">← Back to the catalog</a>
        <h2 class="name">{{ shown.name }}</h2>
        <div>
          @if (rated(); as rating) {
            <p class="rating"><span class="stars" [rating]="rating.average"></span><span class="rating-text">{{ rating.average }} · {{ rating.count }}</span></p>
          }
        </div>
        <p class="price-line">
          <span class="price">{{ price(shown) }}</span>
          <button type="button" class="hint" aria-describedby="price-hint"
            (mouseenter)="hint.set(true)" (mouseleave)="hint.set(false)" (focus)="hint.set(true)" (blur)="hint.set(false)">Price details</button>
          @if (hint()) {
            <span role="tooltip" id="price-hint" class="tooltip">Prices include VAT. Delivery is free from €50.</span>
          }
        </p>
        @if (shown.description) {
          <p class="lead" data-testid="description">{{ shown.description }}</p>
        }
        @if (!availability().inStock) {
          <p class="stock-state" data-testid="stock-state">{{ notice() }}</p>
        }
        <button type="button" class="primary" [disabled]="!availability().inStock" (click)="add(shown)">Add to cart</button>
        @if (!availability().inStock) {
          <section data-testid="back-in-stock" [product]="shown"></section>
        }
        <ul class="assurances">
          @if (availability().inStock) {
            <li data-testid="delivery-promise">{{ promise }}</li>
            <li>In stock, ships within 2 days</li>
          }
          <li>Free returns within 30 days</li>
          <li>Secure payment</li>
        </ul>
        </div>
      </section>
      <div>
        <section data-testid="reviews" [product]="shown" [reviews]="reviews()" (posted)="reviews.set($event)"></section>
      </div>
      <div>
        @if (related().length > 0) {
          <section data-testid="also" [products]="related()"></section>
        }
      </div>
    }
    @if (failed()) {
      <p role="alert" class="error" data-testid="product-error">The product could not be loaded.</p>
    }
  `,
})
export class ProductComponent implements OnChanges {
  private readonly cart = inject(CartStore);
  private readonly toaster = inject(Toaster);
  private readonly router = inject(Router);

  readonly sku = input.required<string>();
  readonly product = signal<Product | null>(null);
  readonly failed = signal(false);
  readonly hint = signal(false);
  readonly promise = deliveryPromise(new Date());
  readonly availability = signal<Availability>({ inStock: true, expectedBack: null });
  readonly reviews = signal<ProductReviews | null>(null);
  readonly related = signal<readonly Product[]>([]);

  /**
   * Going from one product to another keeps this component: the router only changes its `sku`. The page starts again
   * from nothing, which also starts its gallery, its alert and its reviews again.
   */
  ngOnChanges(): void {
    this.product.set(null);
    this.failed.set(false);
    this.related.set([]);
    void this.load();
  }

  private async load(): Promise<void> {
    const [result, stock, reviews] = await Promise.all([productBySku(this.sku()), stockOf([this.sku()]), productReviews(this.sku())]);
    if (result.ok) {
      this.reviews.set(reviews.ok ? reviews.body : null);
      this.availability.set(availabilityOf(stock.ok ? stock.body : null, this.sku()));
      this.product.set(result.body);
      rememberViewed(sessionStorage, result.body);
      void this.loadRelated(result.body);
      return;
    }
    if (result.status === NOT_ON_SALE) {
      this.toaster.info('This product is no longer on sale');
      await this.router.navigateByUrl('/products', { replaceUrl: true });
      return;
    }
    this.failed.set(true);
  }

  add(product: Product): void {
    this.cart.add(product);
    this.toaster.success('Added to your cart');
  }


  private async loadRelated(shown: Product): Promise<void> {
    const inCategory = await productsIn(shown.category);
    this.related.set(inCategory.ok ? relatedProducts(inCategory.body, shown) : []);
  }

  /** The line under the name, once someone has rated the product. */
  rated(): { average: number; count: string } | null {
    const reviews = this.reviews();
    if (reviews === null) return null;
    const summary = ratingSummary(reviews.ratings);
    return summary.count === 0 ? null : { average: summary.average, count: reviewCountLabel(summary.count) };
  }

  notice(): string {
    return outOfStockNotice(this.availability());
  }


  price(product: Product): string {
    return formatPrice(product.price);
  }
}
