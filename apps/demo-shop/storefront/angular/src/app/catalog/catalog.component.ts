import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CATEGORIES, offeredCategory, productsIn, type Product } from '../../../../common/src/catalog-api';
import { formatPrice } from '../../../../common/src/money';
import { matchingProducts } from '../../../../common/src/search';
import { productPhoto, visualVariant } from '../../../../common/src/visual';
import { PhotoDirective } from '../photo.directive';
import { availabilityOf, stockOf, type StockLevel } from '../../../../common/src/inventory-api';
import { CartStore } from '../cart.store';
import { Toaster } from '../toaster.service';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-catalog',
  standalone: true,
  imports: [FormsModule, PhotoDirective, RouterLink],
  template: `
    <section data-testid="catalog">
      <div class="page-head">
        <h2>Catalog</h2>
        <p>Hand-picked essentials for a desk you enjoy working at.</p>
      </div>
      <div class="toolbar">
        <div class="field">
          <label for="catalog-category">Category</label>
          <select id="catalog-category" [ngModel]="category()" (ngModelChange)="choose($event)">
            @for (option of categories; track option.slug) {
              <option [value]="option.slug">{{ option.label }}</option>
            }
          </select>
        </div>
        <div class="field search">
          <label for="catalog-search">Search</label>
          <input id="catalog-search" type="text" autocomplete="off" role="combobox" aria-controls="catalog-suggestions"
            [attr.aria-expanded]="suggestions().length > 0" [ngModel]="term()" (ngModelChange)="term.set($event)" />
          @if (suggestions().length > 0) {
            <ul id="catalog-suggestions" role="listbox" aria-label="Suggestions">
              @for (product of suggestions(); track product.sku) {
                <li role="option" aria-selected="false" (click)="open(product)">{{ product.name }}</li>
              }
            </ul>
          }
        </div>
      </div>
      @if (failed()) {
        <p role="alert" class="error" data-testid="catalog-error">The catalog could not be loaded.</p>
        <button type="button" class="secondary" (click)="load()">Retry</button>
      }
      <ul class="products">
        @for (product of products(); track product.sku) {
          <li data-testid="product-row">
            <a class="photo-link" [routerLink]="['/products', product.sku]" tabindex="-1" aria-hidden="true"><div class="visual" [class.sold-out]="!inStock(product)" [attr.data-category]="product.category" [attr.data-variant]="variant(product)">@if (photo(product.image); as source) { <img class="product-photo" [src]="source" alt="" loading="lazy" /> }@if (!inStock(product)) { <span class="badge out">Out of stock</span> }</div></a>
            <a class="name" [routerLink]="['/products', product.sku]">{{ product.name }}</a>
            <span class="price">{{ price(product) }}</span>
            @if (inStock(product)) {
              <button type="button" class="secondary" [attr.aria-label]="'Add ' + product.name + ' to cart'" (click)="add(product)">Add to cart</button>
            } @else {
              <button type="button" class="secondary" [attr.aria-label]="'Notify me when ' + product.name + ' is back'" (click)="open(product)">Notify me</button>
            }
          </li>
        }
      </ul>
    </section>
  `,
})
export class CatalogComponent implements OnInit {
  private readonly cart = inject(CartStore);
  private readonly toaster = inject(Toaster);
  private readonly router = inject(Router);

  readonly categories = CATEGORIES;
  readonly category = signal(offeredCategory(inject(ActivatedRoute).snapshot.queryParamMap.get('category')));
  readonly products = signal<readonly Product[]>([]);
  readonly failed = signal(false);
  readonly stock = signal<readonly StockLevel[] | null>(null);
  readonly term = signal('');
  readonly suggestions = computed(() => matchingProducts(this.products(), this.term()));

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const result = await productsIn(this.category());
    this.failed.set(!result.ok);
    this.products.set(result.ok ? result.body : []);
    this.stock.set(null);
    if (!result.ok) this.toaster.error('The catalog could not be loaded');
    if (this.products().length === 0) return;
    const levels = await stockOf(this.products().map((product) => product.sku));
    this.stock.set(levels.ok ? levels.body : null);
  }

  choose(category: string): void {
    this.category.set(category);
    void this.load();
  }

  open(product: Product): void {
    void this.router.navigate(['/products', product.sku]);
  }

  add(product: Product): void {
    this.cart.add(product);
    this.toaster.success('Added to your cart');
  }

  variant(product: Product): number {
    return visualVariant(product.sku);
  }

  inStock(product: Product): boolean {
    return availabilityOf(this.stock(), product.sku).inStock;
  }

  photo(image: unknown): string | null {
    return productPhoto(image);
  }

  price(product: Product): string {
    return formatPrice(product.price);
  }
}
