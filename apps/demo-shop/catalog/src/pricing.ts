import { parsePriceValue } from './product-creation.ts';
import type { CatalogEventPublisher, PriceHistory, Product, ProductStore } from './product.ts';

export function parsePriceChange(body: unknown): { readonly price: number } | { readonly error: string } {
  if (typeof body !== 'object' || body === null) return { error: 'The price must be a JSON object.' };
  return parsePriceValue((body as Record<string, unknown>)['price']);
}

export interface PricingDependencies {
  readonly products: ProductStore;
  readonly history: PriceHistory;
  readonly events: CatalogEventPublisher;
  readonly now: () => number;
}

export async function changePrice(sku: string, price: number, dependencies: PricingDependencies): Promise<Product | undefined> {
  const product = await dependencies.products.find(sku);
  if (product === undefined) return undefined;

  await dependencies.products.setPrice(sku, price);
  await dependencies.history.record({ sku, price, previousPrice: product.price, changedAt: dependencies.now() });
  await dependencies.events.publish({ type: 'PriceChanged', payload: { sku, price, previousPrice: product.price } });
  return { ...product, price };
}
