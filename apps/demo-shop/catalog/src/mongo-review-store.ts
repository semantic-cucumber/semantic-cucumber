import type { Collection, Db } from 'mongodb';

import type { Review, ReviewStore, Stars } from './review.ts';

const WITHOUT_ID = { projection: { _id: 0 } } as const;

/** One document per review. */
export class MongoReviewStore implements ReviewStore {
  private readonly reviews: Collection<Review>;

  constructor(database: Db) {
    this.reviews = database.collection<Review>('reviews');
  }

  async insert(review: Review): Promise<void> {
    await this.reviews.insertOne({ ...review });
  }

  async ratingsOf(sku: string): Promise<Readonly<Record<`${Stars}`, number>>> {
    const counted = await this.reviews.aggregate<{ _id: Stars; count: number }>([{ $match: { sku } }, { $group: { _id: '$rating', count: { $sum: 1 } } }]).toArray();
    const ratings = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
    for (const { _id, count } of counted) ratings[`${_id}`] = count;
    return ratings;
  }

  latestOf(sku: string, count: number): Promise<Review[]> {
    return this.reviews.find({ sku }, WITHOUT_ID).sort({ postedAt: -1, _id: -1 }).limit(count).toArray();
  }
}
