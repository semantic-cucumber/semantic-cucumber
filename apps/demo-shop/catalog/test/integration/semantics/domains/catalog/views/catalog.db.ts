import { collection, Systems } from '@semantic-cucumber/system';

import { centsOf } from '../prices';

export type ProductDocument = {
  sku: string;
  name: string;
  category: string;
  price: number;
  status: 'DRAFT' | 'ON_SALE' | 'WITHDRAWN';
  images?: string[];
  description?: string;
};

export type ReviewDocument = { sku: string; customer: string; author: string; rating: number; comment: string; postedAt: string };

export type PriceChangeDocument = { sku: string; price: number; previousPrice: number; changedAt: number };

class CatalogDb extends Systems.DocumentDatabase.with({
  name: 'db:catalog',
  collections: {
    products: collection<ProductDocument>('products', { key: 'sku' }),
    priceHistory: collection<PriceChangeDocument>('price_history'),
    // A document store says no type: the DataTable of a seed is read by these.
    reviews: collection<ReviewDocument>('reviews', {
      types: { sku: 'string', customer: 'string', author: 'string', rating: 'number', comment: 'string', postedAt: 'string' },
    }),
  },
}) {
  async holds(product: { sku: string; category: string; price: number; status: ProductDocument['status']; images?: string[]; description?: string }): Promise<void> {
    await this.driver.insert('products', {
      sku: product.sku,
      name: product.sku.replace(/-/g, ' '),
      category: product.category,
      price: centsOf(product.price),
      status: product.status,
      ...(product.images === undefined ? {} : { images: product.images }),
      ...(product.description === undefined ? {} : { description: product.description }),
    });
  }

  async reset(): Promise<void> {
    await this.driver.deleteAll('products');
    await this.driver.deleteAll('price_history');
    await this.driver.deleteAll('reviews');
  }
}

export const catalogDb = CatalogDb.create();
