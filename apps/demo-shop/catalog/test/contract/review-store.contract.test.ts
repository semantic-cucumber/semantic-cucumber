import { MongoClient, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { MongoReviewStore } from '../../src/mongo-review-store.ts';
import type { Review } from '../../src/review.ts';

const MONGO_URL = process.env['CONTRACT_MONGO_URL'];
const review = (changes: Partial<Review>): Review => ({
  sku: 'mug-blue',
  customer: 'alice@demo-shop.test',
  author: 'Alice',
  rating: 4,
  comment: '',
  postedAt: '2026-10-01',
  ...changes,
});

// Opt-in: needs the bench MongoDB up (`npm run test:contract` in the bench). The database is the contract's own.
describe.skipIf(MONGO_URL === undefined)('the review store on MongoDB', () => {
  let client: MongoClient;
  let database: Db;
  let store: MongoReviewStore;

  beforeAll(async () => {
    client = await new MongoClient(MONGO_URL!).connect();
    database = client.db();
    store = new MongoReviewStore(database);
  });

  beforeEach(async () => {
    await database.collection('reviews').deleteMany({});
  });

  afterAll(async () => {
    await client.close();
  });

  it("counts every rating of a product, and only that product's", async () => {
    await store.insert(review({ rating: 5 }));
    await store.insert(review({ rating: 5 }));
    await store.insert(review({ rating: 2 }));
    await store.insert(review({ sku: 'mug-red', rating: 1 }));

    expect(await store.ratingsOf('mug-blue')).toEqual({ '1': 0, '2': 1, '3': 0, '4': 0, '5': 2 });
  });

  it('gives the latest reviews, the newest first, without the database id, as many as asked', async () => {
    await store.insert(review({ comment: 'first', postedAt: '2026-10-01' }));
    await store.insert(review({ comment: 'second', postedAt: '2026-10-02' }));
    await store.insert(review({ comment: 'third', postedAt: '2026-10-02' }));

    const latest = await store.latestOf('mug-blue', 2);
    expect(latest.map((found) => found.comment)).toEqual(['third', 'second']);
    expect(latest[0]).not.toHaveProperty('_id');
  });
});
