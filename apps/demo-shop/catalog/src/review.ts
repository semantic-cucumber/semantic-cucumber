import type { Product } from './product.ts';

export type Stars = 1 | 2 | 3 | 4 | 5;

export interface Review {
  readonly sku: string;
  /** The customer's e-mail, as the token names them: kept, never shown. */
  readonly customer: string;
  /** The first name the customer gave customers, shown on the review. */
  readonly author: string;
  readonly rating: Stars;
  readonly comment: string;
  /** A date, YYYY-MM-DD. */
  readonly postedAt: string;
}

export interface ReviewStore {
  insert(review: Review): Promise<void>;
  /** How many reviews give each rating. */
  ratingsOf(sku: string): Promise<Readonly<Record<`${Stars}`, number>>>;
  /** The latest reviews, the newest first. */
  latestOf(sku: string, count: number): Promise<Review[]>;
}

/** customers, asked on behalf of the customer: the token the customer sent is the one catalog forwards. */
export interface CustomerDirectory {
  /** The customer's name, or undefined when customers does not know the token's customer any more. */
  nameOf(authorization: string): Promise<string | undefined>;
}

export class CustomersUnavailableError extends Error {}

export type ParsedReview = { readonly rating: Stars; readonly comment: string } | { readonly error: string };

const LONGEST_COMMENT = 2000;
/** Enough for a product page: the ratings count them all. */
export const LATEST_REVIEWS = 20;

export function parseReview(body: unknown): ParsedReview {
  if (typeof body !== 'object' || body === null) return { error: 'The review must be a JSON object.' };
  const { rating, comment = '' } = body as Record<string, unknown>;
  if (!Number.isInteger(rating) || (rating as number) < 1 || (rating as number) > 5) return { error: 'rating must be from one to five stars.' };
  if (typeof comment !== 'string') return { error: 'comment must be a text.' };
  if (comment.length > LONGEST_COMMENT) return { error: `comment must be at most ${LONGEST_COMMENT} characters.` };
  return { rating: rating as Stars, comment: comment.trim() };
}

/** A review shows its author's first name only. */
export function authorOf(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

export function dayOf(epochMilliseconds: number): string {
  return new Date(epochMilliseconds).toISOString().slice(0, 10);
}

/** What anybody reads of a review: neither the customer's e-mail nor the product it is on. */
export function reviewView({ author, rating, comment, postedAt }: Review) {
  return { author, rating, comment, postedAt };
}

export function isReviewable(product: Product | undefined): product is Product {
  return product?.status === 'ON_SALE';
}
