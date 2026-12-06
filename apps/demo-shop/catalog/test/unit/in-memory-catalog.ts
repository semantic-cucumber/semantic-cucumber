import type { CatalogEvent, CatalogEventPublisher, PriceChange, PriceHistory, Product, ProductStatus, ProductStore } from '../../src/product.ts';
import { CustomersUnavailableError, type CustomerDirectory, type Review, type ReviewStore, type Stars } from '../../src/review.ts';

/** The stores' contract kept in memory, so the use cases are tested without a database. */
export class InMemoryCatalog implements ProductStore, PriceHistory {
  readonly products = new Map<string, Product>();
  readonly changes: PriceChange[] = [];

  async insert(product: Product): Promise<void> {
    this.products.set(product.sku, product);
  }

  async find(sku: string): Promise<Product | undefined> {
    return this.products.get(sku);
  }

  async setStatus(sku: string, status: ProductStatus): Promise<void> {
    this.update(sku, { status });
  }

  async setPrice(sku: string, price: number): Promise<void> {
    this.update(sku, { price });
  }

  async onSaleIn(category: string): Promise<Product[]> {
    return [...this.products.values()].filter((product) => product.category === category && product.status === 'ON_SALE');
  }

  async record(change: PriceChange): Promise<void> {
    this.changes.push(change);
  }

  private update(sku: string, changes: Partial<Product>): void {
    const product = this.products.get(sku);
    if (product !== undefined) this.products.set(sku, { ...product, ...changes });
  }
}

export class RecordingPublisher implements CatalogEventPublisher {
  readonly published: CatalogEvent[] = [];

  async publish(event: CatalogEvent): Promise<void> {
    this.published.push(event);
  }
}

export const blueMug: Product = { sku: 'mug-blue', name: 'Blue mug', category: 'mugs', price: 1290, status: 'ON_SALE' };

export class InMemoryReviews implements ReviewStore {
  readonly reviews: Review[] = [];

  async insert(review: Review): Promise<void> {
    this.reviews.push(review);
  }

  async ratingsOf(sku: string): Promise<Readonly<Record<`${Stars}`, number>>> {
    const ratings = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
    for (const review of this.reviews) if (review.sku === sku) ratings[`${review.rating}`] += 1;
    return ratings;
  }

  async latestOf(sku: string, count: number): Promise<Review[]> {
    return this.reviews.filter((review) => review.sku === sku).reverse().slice(0, count);
  }
}

/** customers as catalog asks it: a name per token, or no answer at all. */
export class KnownCustomers implements CustomerDirectory {
  readonly asked: string[] = [];

  constructor(
    private readonly names: Readonly<Record<string, string>>,
    private readonly reachable = true,
  ) {}

  async nameOf(authorization: string): Promise<string | undefined> {
    this.asked.push(authorization);
    if (!this.reachable) throw new CustomersUnavailableError('customers is down');
    return this.names[authorization];
  }
}
