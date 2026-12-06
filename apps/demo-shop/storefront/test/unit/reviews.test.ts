import { describe, expect, it } from 'vitest';
import { isStars, NO_REVIEWS, postedOn, ratingSummary, reviewCountLabel, starsLabel, starsOf, withPostedReview, type ProductReviews } from '../../common/src/reviews-api';

const ratings = { '1': 0, '2': 1, '3': 4, '4': 15, '5': 106 } as const;

describe('the summary of the ratings', () => {
  it('counts them and averages them to one decimal', () => {
    const summary = ratingSummary(ratings);
    expect(summary.count).toBe(126);
    expect(summary.average).toBe(4.8);
  });

  it('gives each value its share, from five stars down to one', () => {
    expect(ratingSummary(ratings).shares).toEqual([
      { stars: 5, count: 106, percent: 84 },
      { stars: 4, count: 15, percent: 12 },
      { stars: 3, count: 4, percent: 3 },
      { stars: 2, count: 1, percent: 1 },
      { stars: 1, count: 0, percent: 0 },
    ]);
  });

  it('is empty, not a division by zero, when nobody has rated yet', () => {
    const summary = ratingSummary(NO_REVIEWS.ratings);
    expect(summary.count).toBe(0);
    expect(summary.average).toBe(0);
    expect(summary.shares.every((share) => share.percent === 0)).toBe(true);
  });
});

describe('a review catalog has just published', () => {
  it('is counted with its rating and shown first', () => {
    const before: ProductReviews = { ratings, reviews: [{ author: 'Chloé', rating: 5, comment: 'Warm light', postedAt: '2026-10-08' }] };
    const posted = { author: 'Customer', rating: 4, comment: '', postedAt: '2026-10-10' } as const;
    const after = withPostedReview(before, posted);
    expect(after.ratings['4']).toBe(16);
    expect(after.reviews[0]).toEqual(posted);
    expect(after.reviews).toHaveLength(2);
  });
});

describe('the words and stars of a rating', () => {
  it('reads out of five', () => {
    expect(starsLabel(4)).toBe('4 out of 5 stars');
  });

  it('fills as many stars as the rating, rounded, and leaves the others empty', () => {
    expect(starsOf(4)).toEqual({ filled: '★★★★', empty: '★' });
    expect(starsOf(4.6)).toEqual({ filled: '★★★★★', empty: '' });
    expect(starsOf(0)).toEqual({ filled: '', empty: '★★★★★' });
  });

  it('counts reviews in the singular and the plural', () => {
    expect(reviewCountLabel(1)).toBe('1 review');
    expect(reviewCountLabel(126)).toBe('126 reviews');
  });

  it('is a whole number from one to five', () => {
    expect(isStars(1)).toBe(true);
    expect(isStars(5)).toBe(true);
    expect(isStars(0)).toBe(false);
    expect(isStars(3.5)).toBe(false);
  });
});

describe('the day a review was posted', () => {
  it('is written out', () => {
    expect(postedOn('2026-10-08')).toBe('8 October 2026');
  });

  it('is left as catalog gave it when it is not a date', () => {
    expect(postedOn('yesterday')).toBe('yesterday');
  });
});
