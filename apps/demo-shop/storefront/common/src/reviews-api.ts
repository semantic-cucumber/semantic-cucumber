import { callApi, type ApiResult } from './api';

const CATALOG = '/api/catalog';

export type Stars = 1 | 2 | 3 | 4 | 5;

export interface Review {
  readonly author: string;
  readonly rating: Stars;
  readonly comment: string;
  /** A date, YYYY-MM-DD. */
  readonly postedAt: string;
}

/** How many ratings of each value catalog counts, and the latest reviews: not every one of them. */
export interface ProductReviews {
  readonly ratings: Readonly<Record<`${Stars}`, number>>;
  readonly reviews: readonly Review[];
}

export interface RatingShare {
  readonly stars: Stars;
  readonly count: number;
  readonly percent: number;
}

export interface RatingSummary {
  readonly count: number;
  /** Rounded to one decimal; zero when nobody has rated yet. */
  readonly average: number;
  /** From five stars down to one. */
  readonly shares: readonly RatingShare[];
}

export const STAR_VALUES: readonly Stars[] = [5, 4, 3, 2, 1];

/** Everybody reads the reviews of a product on sale. */
export function productReviews(sku: string): Promise<ApiResult<ProductReviews>> {
  return callApi({ method: 'GET', path: `${CATALOG}/products/${encodeURIComponent(sku)}/reviews` });
}

/** Only a signed-in customer rates; catalog asks customers for their name, with their token, and shows their first name. */
export function postReview(token: string | null, sku: string, review: { rating: Stars; comment: string }): Promise<ApiResult<Review>> {
  return callApi({ method: 'POST', path: `${CATALOG}/products/${encodeURIComponent(sku)}/reviews`, body: review, token });
}

export function ratingSummary(ratings: ProductReviews['ratings']): RatingSummary {
  const count = STAR_VALUES.reduce((total, stars) => total + (ratings[`${stars}`] ?? 0), 0);
  const points = STAR_VALUES.reduce((total, stars) => total + stars * (ratings[`${stars}`] ?? 0), 0);
  return {
    count,
    average: count === 0 ? 0 : Math.round((points / count) * 10) / 10,
    shares: STAR_VALUES.map((stars) => {
      const counted = ratings[`${stars}`] ?? 0;
      return { stars, count: counted, percent: count === 0 ? 0 : Math.round((counted / count) * 100) };
    }),
  };
}

/** The reviews once catalog has published one more: counted, and shown first. */
export function withPostedReview(current: ProductReviews, posted: Review): ProductReviews {
  const key = `${posted.rating}` as const;
  return { ratings: { ...current.ratings, [key]: (current.ratings[key] ?? 0) + 1 }, reviews: [posted, ...current.reviews] };
}

export const NO_REVIEWS: ProductReviews = { ratings: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 }, reviews: [] };

export function reviewCountLabel(count: number): string {
  return count === 1 ? '1 review' : `${count} reviews`;
}

/** "4 out of 5 stars": what a screen reader says, and what the page reads back. */
export function starsLabel(rating: number): string {
  return `${rating} out of 5 stars`;
}

/** The stars a rating fills, then those it leaves empty. */
export function starsOf(rating: number): { filled: string; empty: string } {
  const filled = Math.max(0, Math.min(5, Math.round(rating)));
  return { filled: '★'.repeat(filled), empty: '★'.repeat(5 - filled) };
}

const DAY_MONTH_YEAR = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function postedOn(postedAt: string): string {
  const date = new Date(`${postedAt}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? postedAt : DAY_MONTH_YEAR.format(date);
}

export function isStars(value: number): value is Stars {
  return Number.isInteger(value) && value >= 1 && value <= 5;
}
