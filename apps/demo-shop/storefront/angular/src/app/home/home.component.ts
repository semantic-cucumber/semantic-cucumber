import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HOME_PHOTO, HOME_TILES } from '../../../../common/src/home';
import { recentlyViewed } from '../../../../common/src/recently-viewed';
import { PhotoDirective } from '../photo.directive';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-home',
  standalone: true,
  imports: [PhotoDirective, RouterLink],
  template: `
    <section class="card hero" data-testid="home">
      <div>
        <span class="eyebrow">New season · Desk essentials</span>
        <h2>Everything for your desk, delivered</h2>
        <p class="lead">Lamps, chairs and notebooks, shipped from our warehouse within two days.</p>
        <div class="actions">
          <a class="cta" routerLink="/products">Browse the catalog</a>
          <a class="secondary" routerLink="/login">I have an account</a>
        </div>
      </div>
      <div class="visual hero-visual" data-category="lamps" aria-hidden="true"><img class="product-photo" [src]="photo" alt="" loading="lazy" /></div>
    </section>
    @if (viewed.length > 0) {
      <section class="recently-viewed" data-testid="recently-viewed">
        <h3>Recently viewed</h3>
        <ul>
          @for (item of viewed; track item.sku) {
            <li><a [routerLink]="['/products', item.sku]">{{ item.name }}</a></li>
          }
        </ul>
      </section>
    }
    <section class="categories">
      <h3>Shop by category</h3>
      @for (tile of tiles; track tile.slug) {
        <a class="category-tile" routerLink="/products" [queryParams]="{ category: tile.slug }">
          <div class="visual" [attr.data-category]="tile.slug" aria-hidden="true"><img class="product-photo" [src]="tile.image" alt="" loading="lazy" /></div>
          <strong>{{ tile.label }}</strong>
          <span>{{ tile.tagline }}</span>
        </a>
      }
    </section>
    <section class="perks">
      <div class="perk"><i class="delivery" aria-hidden="true"></i><div><b>Delivered in 2 days</b>From our own warehouse, tracked all the way.</div></div>
      <div class="perk"><i class="returns" aria-hidden="true"></i><div><b>Free returns</b>Changed your mind? You have 30 days.</div></div>
      <div class="perk"><i class="secure" aria-hidden="true"></i><div><b>Secure payment</b>Handled by our payment partner.</div></div>
    </section>
  `,
})
export class HomeComponent {
  readonly tiles = HOME_TILES;
  readonly photo = HOME_PHOTO;
  readonly viewed = recentlyViewed(sessionStorage);
}
