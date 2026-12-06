import { h } from './core';
import { productPhoto, visualVariant } from '../../common/src/visual';

/** A photo that hides itself when it cannot load, uncovering what lies under it. */
export function photo(image: unknown): HTMLElement | null {
  const source = productPhoto(image);
  if (source === null) return null;
  return h('img', { class: 'product-photo', src: source, alt: '', loading: 'lazy', onError: (event: Event) => ((event.target as HTMLElement).hidden = true) });
}

/** A product's picture: its photo over its tinted drawing, which shows when there is no photo; greyed and badged when out of stock. */
export function productVisual(product: { readonly sku: string; readonly category: string; readonly image?: string }, inStock = true): HTMLElement {
  return h('div', { class: inStock ? 'visual' : 'visual sold-out', 'data-category': product.category, 'data-variant': visualVariant(product.sku) },
    photo(product.image),
    inStock ? null : h('span', { class: 'badge out' }, 'Out of stock'),
  );
}
