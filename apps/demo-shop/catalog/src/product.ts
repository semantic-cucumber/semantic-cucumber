export type ProductStatus = 'DRAFT' | 'ON_SALE' | 'WITHDRAWN';

export interface Product {
  readonly sku: string;
  readonly name: string;
  readonly category: string;
  /** In cents: a price never goes through a float. */
  readonly price: number;
  readonly status: ProductStatus;
  /** Every photo of the product, the main one first. */
  readonly images?: readonly string[];
  readonly description?: string;
}

export interface PriceChange {
  readonly sku: string;
  readonly price: number;
  readonly previousPrice: number;
  /** Epoch milliseconds. */
  readonly changedAt: number;
}

export type CatalogEvent =
  | { readonly type: 'PriceChanged'; readonly payload: { readonly sku: string; readonly price: number; readonly previousPrice: number } }
  | { readonly type: 'ProductWithdrawn'; readonly payload: { readonly sku: string } };

export interface CatalogEventPublisher {
  publish(event: CatalogEvent): Promise<void>;
}

export interface ProductStore {
  insert(product: Product): Promise<void>;
  find(sku: string): Promise<Product | undefined>;
  setStatus(sku: string, status: ProductStatus): Promise<void>;
  setPrice(sku: string, price: number): Promise<void>;
  onSaleIn(category: string): Promise<Product[]>;
}

/** Every price a product had, kept for the merchandisers and the price-display rules. */
export interface PriceHistory {
  record(change: PriceChange): Promise<void>;
}
