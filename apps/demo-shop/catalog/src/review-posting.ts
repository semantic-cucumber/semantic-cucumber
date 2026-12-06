import type { ProductStore } from './product.ts';
import { authorOf, dayOf, isReviewable, type CustomerDirectory, type Review, type ReviewStore, type Stars } from './review.ts';

export interface ReviewPostingDependencies {
  readonly products: ProductStore;
  readonly reviews: ReviewStore;
  readonly customers: CustomerDirectory;
  readonly now: () => number;
}

export type ReviewPosting = { readonly review: Review } | { readonly unknownProduct: true } | { readonly unknownCustomer: true };

/** The product is checked before customers is asked: a review of nothing costs no call. */
export async function postReview(
  sku: string,
  given: { readonly customer: string; readonly authorization: string; readonly rating: Stars; readonly comment: string },
  dependencies: ReviewPostingDependencies,
): Promise<ReviewPosting> {
  if (!isReviewable(await dependencies.products.find(sku))) return { unknownProduct: true };
  const name = await dependencies.customers.nameOf(given.authorization);
  if (name === undefined) return { unknownCustomer: true };

  const review: Review = { sku, customer: given.customer, author: authorOf(name), rating: given.rating, comment: given.comment, postedAt: dayOf(dependencies.now()) };
  await dependencies.reviews.insert(review);
  return { review };
}
