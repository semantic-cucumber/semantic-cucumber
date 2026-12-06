import type { CatalogEventPublisher, Product, ProductStore } from './product.ts';

export async function putOnSale(sku: string, products: ProductStore): Promise<Product | undefined> {
  const product = await products.find(sku);
  if (product === undefined) return undefined;

  await products.setStatus(sku, 'ON_SALE');
  return { ...product, status: 'ON_SALE' };
}

export interface WithdrawalDependencies {
  readonly products: ProductStore;
  readonly events: CatalogEventPublisher;
}

// Withdrawn, not deleted: past orders still name the SKU, and the product may come back on sale.
export async function withdraw(sku: string, dependencies: WithdrawalDependencies): Promise<Product | undefined> {
  const product = await dependencies.products.find(sku);
  if (product === undefined) return undefined;

  await dependencies.products.setStatus(sku, 'WITHDRAWN');
  await dependencies.events.publish({ type: 'ProductWithdrawn', payload: { sku } });
  return { ...product, status: 'WITHDRAWN' };
}
