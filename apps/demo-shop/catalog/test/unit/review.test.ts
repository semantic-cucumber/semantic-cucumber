import { describe, expect, it } from 'vitest';

import { authorOf, parseReview } from '../../src/review.ts';

describe('reading a review', () => {
  it('takes a rating and a trimmed comment, an empty one when absent', () => {
    expect(parseReview({ rating: 5, comment: '  Lovely  ' })).toEqual({ rating: 5, comment: 'Lovely' });
    expect(parseReview({ rating: 1 })).toEqual({ rating: 1, comment: '' });
  });

  it.each([
    ['no body', undefined],
    ['no rating', { comment: 'x' }],
    ['a rating of zero', { rating: 0 }],
    ['half a star', { rating: 3.5 }],
    ['a comment that is not a text', { rating: 3, comment: 3 }],
    ['a comment too long', { rating: 3, comment: 'x'.repeat(2001) }],
  ])('refuses %s', (_label, body) => {
    expect(parseReview(body)).toHaveProperty('error');
  });
});

describe('the author of a review', () => {
  it('is the first name only', () => {
    expect(authorOf('Alice Martin')).toBe('Alice');
    expect(authorOf('  Bob ')).toBe('Bob');
  });
});
