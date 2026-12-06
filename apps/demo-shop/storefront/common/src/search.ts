import type { Product } from './catalog-api';

/**
 * The products whose name holds the term, whatever the case. catalog has no search route: the storefront narrows
 * the category it already holds. No term, no suggestion.
 */
export function matchingProducts(products: readonly Product[], term: string): Product[] {
  const wanted = term.trim().toLowerCase();
  if (wanted === '') return [];
  return products.filter((product) => product.name.toLowerCase().includes(wanted));
}
