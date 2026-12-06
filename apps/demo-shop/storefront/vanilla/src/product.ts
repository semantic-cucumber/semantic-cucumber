import { h } from './core';
import { cartStore } from './cart-store';
import { navigate } from './router';
import { toaster } from './toaster';
import { productBySku, type Product } from '../../common/src/catalog-api';
import { formatPrice } from '../../common/src/money';
import { gallery } from './gallery';
import { relatedSection } from './related';
import { stockAlert } from './stock-alert';
import { availabilityOf, outOfStockNotice, stockOf, type Availability } from '../../common/src/inventory-api';
import { productReviews, type ProductReviews } from '../../common/src/reviews-api';
import { ratingLine, reviewsSection } from './reviews';
import { rememberViewed } from '../../common/src/recently-viewed';
import { deliveryPromise } from '../../common/src/delivery-promise';

const NOT_ON_SALE = 404;

export function product(main: HTMLElement, params: Record<string, string>): void {
  main.replaceChildren();
  const sku = params['sku'] ?? '';
  void Promise.all([productBySku(sku), stockOf([sku]), productReviews(sku)]).then(([result, stock, reviews]) => {
    if (result.ok) {
      rememberViewed(sessionStorage, result.body);
      paintProduct(main, result.body, availabilityOf(stock.ok ? stock.body : null, sku), reviews.ok ? reviews.body : null);
      return;
    }
    if (result.status === NOT_ON_SALE) {
      toaster.info('This product is no longer on sale');
      navigate('/products', true);
      return;
    }
    main.replaceChildren(h('p', { role: 'alert', class: 'error', 'data-testid': 'product-error' }, 'The product could not be loaded.'));
  });
}

function paintProduct(main: HTMLElement, shown: Product, availability: Availability, reviews: ProductReviews | null): void {
  const line = h('p', { class: 'price-line' }, h('span', { class: 'price' }, formatPrice(shown.price)));
  const tooltip = h('span', { role: 'tooltip', id: 'price-hint', class: 'tooltip' }, 'Prices include VAT. Delivery is free from €50.');
  const show = (): void => void line.append(tooltip);
  const hide = (): void => tooltip.remove();
  line.append(h('button', { type: 'button', class: 'hint', 'aria-describedby': 'price-hint', onMouseenter: show, onMouseleave: hide, onFocus: show, onBlur: hide }, 'Price details'));
  const add = (): void => {
    cartStore.add(shown);
    toaster.success('Added to your cart');
  };
  const rating = h('div', {});
  const opinions = h('div', {});
  const paintReviews = (current: ProductReviews | null): void => {
    rating.replaceChildren(...[ratingLine(current)].filter((element): element is HTMLElement => element !== null));
    opinions.replaceChildren(reviewsSection(shown, current, paintReviews));
  };
  paintReviews(reviews);
  main.replaceChildren(
    h('section', { class: 'product-page', 'data-testid': 'product' },
      gallery(shown, availability.inStock),
      h('div', {},
        h('a', { class: 'back', href: '/products' }, '← Back to the catalog'),
        h('h2', { class: 'name' }, shown.name),
        rating,
        line,
        shown.description ? h('p', { class: 'lead', 'data-testid': 'description' }, shown.description) : null,
        availability.inStock ? null : h('p', { class: 'stock-state', 'data-testid': 'stock-state' }, outOfStockNotice(availability)),
        h('button', { type: 'button', class: 'primary', disabled: !availability.inStock, onClick: add }, 'Add to cart'),
        availability.inStock ? null : stockAlert(shown),
        h('ul', { class: 'assurances' },
          availability.inStock ? h('li', { 'data-testid': 'delivery-promise' }, deliveryPromise(new Date())) : null,
          availability.inStock ? h('li', {}, 'In stock, ships within 2 days') : null,
          h('li', {}, 'Free returns within 30 days'),
          h('li', {}, 'Secure payment'),
        ),
      ),
    ),
    opinions,
    relatedSection(shown),
  );
}
