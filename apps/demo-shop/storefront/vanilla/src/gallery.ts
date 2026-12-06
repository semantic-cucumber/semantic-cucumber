import { h } from './core';
import { productVisual } from './visual';
import type { Product } from '../../common/src/catalog-api';
import { productGallery } from '../../common/src/visual';

/** The photos of a product: the one chosen shown large, a thumbnail for each when there are several. */
export function gallery(product: Product, inStock: boolean): HTMLElement {
  const photos = productGallery(product);
  const element = h('div', { class: 'gallery' });
  const paint = (chosen: number): void => {
    const thumbnails =
      photos.length > 1
        ? h('div', { class: 'thumbs' },
            ...photos.map((source, index) =>
              h('button', {
                type: 'button',
                class: index === chosen ? 'thumb-photo current' : 'thumb-photo',
                'aria-label': `Show photo ${index + 1}`,
                'aria-pressed': String(index === chosen),
                onClick: () => paint(index),
              }, h('img', { src: source, alt: '', loading: 'lazy' })),
            ),
          )
        : null;
    const main = productVisual({ ...product, image: photos[chosen] }, inStock);
    element.replaceChildren(...(thumbnails === null ? [main] : [thumbnails, main]));
  };
  paint(0);
  return element;
}
