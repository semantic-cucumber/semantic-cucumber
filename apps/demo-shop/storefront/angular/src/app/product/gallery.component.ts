import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { Product } from '../../../../common/src/catalog-api';
import { productGallery, visualVariant } from '../../../../common/src/visual';
import { PhotoDirective } from '../photo.directive';

/** The photos of a product: the one chosen shown large, a thumbnail for each when there are several. */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'div.gallery',
  standalone: true,
  imports: [PhotoDirective],
  template: `
    @if (photos().length > 1) {
      <div class="thumbs">
        @for (source of photos(); track $index) {
          <button type="button" [class]="$index === chosen() ? 'thumb-photo current' : 'thumb-photo'" [attr.aria-label]="'Show photo ' + ($index + 1)"
            [attr.aria-pressed]="$index === chosen()" (click)="chosen.set($index)"><img [src]="source" alt="" loading="lazy" /></button>
        }
      </div>
    }
    <div class="visual" [class.sold-out]="!inStock()" [attr.data-category]="product().category" [attr.data-variant]="variant()">@if (photos()[chosen()]; as source) { <img class="product-photo" [src]="source" alt="" loading="lazy" /> }@if (!inStock()) { <span class="badge out">Out of stock</span> }</div>
  `,
})
export class GalleryComponent {
  readonly product = input.required<Product>();
  readonly inStock = input.required<boolean>();
  readonly chosen = signal(0);
  readonly photos = computed(() => productGallery(this.product()));
  readonly variant = computed(() => visualVariant(this.product().sku));
}
