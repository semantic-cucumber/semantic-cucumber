import { MongoClient, type Db } from 'mongodb';

export type ProductDocument = {
  sku: string;
  name: string;
  category: string;
  price: number;
  status: string;
  images?: string[];
  description?: string;
};

export type ReviewDocument = { sku: string; customer: string; author: string; rating: number; comment: string; postedAt: string };

export type NewProduct = { sku: string; category: string; priceInCents: number; status: string; images?: string[]; description?: string };

export class CatalogDatabase {
  private readonly client: MongoClient;
  private readonly database: Db;

  private constructor(client: MongoClient) {
    this.client = client;
    this.database = client.db();
  }

  static async connect(url: string): Promise<CatalogDatabase> {
    return new CatalogDatabase(await new MongoClient(url).connect());
  }

  async deleteEverything(): Promise<void> {
    await Promise.all(['products', 'price_history', 'reviews'].map((name) => this.database.collection(name).deleteMany({})));
  }

  async holds(product: NewProduct): Promise<void> {
    await this.database.collection<ProductDocument>('products').insertOne({
      sku: product.sku,
      name: product.sku.replace(/-/g, ' '),
      category: product.category,
      price: product.priceInCents,
      status: product.status,
      ...(product.images === undefined ? {} : { images: product.images }),
      ...(product.description === undefined ? {} : { description: product.description }),
    });
  }

  async hasReview(review: ReviewDocument): Promise<void> {
    await this.database.collection<ReviewDocument>('reviews').insertOne(review);
  }

  readProducts(): Promise<ProductDocument[]> {
    return this.database.collection<ProductDocument>('products').find({}, { projection: { _id: 0 } }).sort({ sku: 1 }).toArray();
  }

  readReviews(): Promise<ReviewDocument[]> {
    return this.database.collection<ReviewDocument>('reviews').find({}, { projection: { _id: 0 } }).toArray();
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}
