import type { Collection, Db } from 'mongodb';

import type { PriceChange, PriceHistory, Product, ProductStatus, ProductStore } from './product.ts';

const WITHOUT_ID = { projection: { _id: 0 } } as const;

/** The products and their price history, one document per product and one per price change. */
export class MongoProductStore implements ProductStore, PriceHistory {
  private readonly products: Collection<Product>;
  private readonly priceHistory: Collection<PriceChange>;

  constructor(database: Db) {
    this.products = database.collection<Product>('products');
    this.priceHistory = database.collection<PriceChange>('price_history');
  }

  async insert(product: Product): Promise<void> {
    await this.products.insertOne({ ...product });
  }

  async find(sku: string): Promise<Product | undefined> {
    return (await this.products.findOne({ sku }, WITHOUT_ID)) ?? undefined;
  }

  async setStatus(sku: string, status: ProductStatus): Promise<void> {
    await this.products.updateOne({ sku }, { $set: { status } });
  }

  async setPrice(sku: string, price: number): Promise<void> {
    await this.products.updateOne({ sku }, { $set: { price } });
  }

  onSaleIn(category: string): Promise<Product[]> {
    return this.products.find({ category, status: 'ON_SALE' }, WITHOUT_ID).sort({ sku: 1 }).toArray();
  }

  async record(change: PriceChange): Promise<void> {
    await this.priceHistory.insertOne({ ...change });
  }
}
