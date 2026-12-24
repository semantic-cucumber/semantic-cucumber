import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Product } from '../../../../common/src/catalog-api';
import { formatPrice } from '../../../../common/src/money';
import { productPhoto, visualVariant } from '../../../../common/src/visual';
import { CartStore } from '../cart.store';
import { PhotoDirective } from '../photo.directive';
import { Toaster } from '../toaster.service';

/** Other products of the same category, under the reviews. */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'section[data-testid=also]',
  standalone: true,
  imports: [PhotoDirective, RouterLink],
  host: { class: 'also', 'aria-labelledby': 'also-title' },
  template: `
    <h3 id="also-title">You may also like</h3>
    <ul class="products">
      @for (product of products(); track product.sku) {
        <li data-testid="related-product">
          <a class="photo-link" [routerLink]="['/products', product.sku]" tabindex="-1" aria-hidden="true"><div class="visual" [attr.data-category]="product.category" [attr.data-variant]="variant(product)">@if (photo(product.image); as source) { <img class="product-photo" [src]="source" alt="" loading="lazy" /> }</div></a>
          <a class="name" [routerLink]="['/products', product.sku]">{{ product.name }}</a>
          <span class="price">{{ price(product) }}</span>
          <button type="button" class="secondary" [attr.aria-label]="'Add ' + product.name + ' to cart'" (click)="add(product)">Add to cart</button>
        </li>
      }
    </ul>
  `,
})
export class RelatedComponent {
  private readonly cart = inject(CartStore);
  private readonly toaster = inject(Toaster);

  readonly products = input.required<readonly Product[]>();

  add(product: Product): void {
    this.cart.add(product);
    this.toaster.success('Added to your cart');
  }

  photo(image: unknown): string | null {
    return productPhoto(image);
  }

  variant(product: Product): number {
    return visualVariant(product.sku);
  }

  price(product: Product): string {
    return formatPrice(product.price);
  }
}
