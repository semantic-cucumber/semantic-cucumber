import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ASSETS = fileURLToPath(new URL('../../../common/public/assets/', import.meta.url));

/**
 * The photos the shop has of a product, as catalog would serve them: the test data carries them, so that the
 * replay shows the shop as it looks. A product the shop has no photo of gets none, and shows its drawing.
 */
export function shopPhotosOf(sku: string): { image?: string; images?: string[] } {
  const main = `/assets/products/${sku}.webp`;
  if (!existsSync(`${ASSETS}products/${sku}.webp`)) return {};
  const details = [`/assets/products/details/${sku}-detail.webp`, `/assets/products/details/${sku}-closeup.webp`].filter((path) =>
    existsSync(`${ASSETS}${path.slice('/assets/'.length)}`),
  );
  return { image: main, images: [main, ...details] };
}
