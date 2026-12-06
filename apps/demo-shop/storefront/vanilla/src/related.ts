import { h } from './core';
import { cartStore } from './cart-store';
import { toaster } from './toaster';
import { productsIn, relatedProducts, type Product } from '../../common/src/catalog-api';
import { formatPrice } from '../../common/src/money';
import { productVisual } from './visual';

/** Other products of the same category, under the reviews; nothing at all when there are none to show. */
export function relatedSection(shown: Product): HTMLElement {
  const holder = h('div', {});
  void productsIn(shown.category).then((result) => {
    const related = result.ok ? relatedProducts(result.body, shown) : [];
    if (related.length === 0) return;
    holder.replaceChildren(
      h('section', { class: 'also', 'data-testid': 'also', 'aria-labelledby': 'also-title' },
        h('h3', { id: 'also-title' }, 'You may also like'),
        h('ul', { class: 'products' }, ...related.map(card)),
      ),
    );
  });
  return holder;
}

function card(product: Product): HTMLElement {
  const add = (): void => {
    cartStore.add(product);
    toaster.success('Added to your cart');
  };
  const page = `/products/${encodeURIComponent(product.sku)}`;
  return h('li', { 'data-testid': 'related-product' },
    h('a', { class: 'photo-link', href: page, tabindex: '-1', 'aria-hidden': 'true' }, productVisual(product)),
    h('a', { class: 'name', href: page }, product.name),
    h('span', { class: 'price' }, formatPrice(product.price)),
    h('button', { type: 'button', class: 'secondary', 'aria-label': `Add ${product.name} to cart`, onClick: add }, 'Add to cart'),
  );
}
