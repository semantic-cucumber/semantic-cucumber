import { h } from './core';
import { session } from './session';
import { toaster } from './toaster';
import type { Product } from '../../common/src/catalog-api';
import {
  isStars,
  postedOn,
  postReview,
  ratingSummary,
  reviewCountLabel,
  STAR_VALUES,
  starsLabel,
  starsOf,
  withPostedReview,
  type ProductReviews,
  type Review,
} from '../../common/src/reviews-api';
import { reviewDraftsInTheBrowser } from '../../common/src/review-drafts';

export function stars(rating: number): HTMLElement {
  const { filled, empty } = starsOf(rating);
  return h('span', { class: 'stars', role: 'img', 'aria-label': starsLabel(rating) }, filled, empty === '' ? null : h('s', {}, empty));
}

/** The line under the product's name: its average and how many rated it, once someone has. */
export function ratingLine(reviews: ProductReviews | null): HTMLElement | null {
  if (reviews === null) return null;
  const summary = ratingSummary(reviews.ratings);
  if (summary.count === 0) return null;
  return h('p', { class: 'rating' }, stars(summary.average), h('span', { class: 'rating-text' }, `${summary.average} · ${reviewCountLabel(summary.count)}`));
}

/**
 * The reviews of a product, and the form to rate it for a signed-in customer. `reviews` is null when catalog could
 * not give them: the page says so and offers no form, a rating would land nowhere.
 */
export function reviewsSection(product: Product, reviews: ProductReviews | null, posted: (next: ProductReviews) => void): HTMLElement {
  const section = h('section', { class: 'reviews', 'data-testid': 'reviews', 'aria-labelledby': 'reviews-title' }, h('h3', { id: 'reviews-title' }, 'Reviews'));
  if (reviews === null) {
    section.append(h('p', { class: 'empty', 'data-testid': 'reviews-error' }, 'The reviews could not be loaded.'));
    return section;
  }
  const summary = ratingSummary(reviews.ratings);
  section.append(
    h('div', { class: 'reviews-layout' },
      h('div', { class: 'reviews-overview' },
        ...(summary.count === 0
          ? [h('p', { class: 'no-reviews', 'data-testid': 'no-reviews' }, 'No reviews yet. Be the first to rate it.')]
          : [
              h('p', { class: 'average', 'data-testid': 'review-summary' },
                h('strong', { class: 'value' }, summary.average), stars(summary.average), h('span', { class: 'count' }, reviewCountLabel(summary.count)),
              ),
              h('ul', { class: 'distribution' },
                ...summary.shares.map((share) =>
                  h('li', { 'data-testid': 'rating-share' },
                    h('span', { class: 'stars-label' }, `${share.stars} ★`),
                    h('span', { class: 'bar' }, h('i', { style: `width: ${share.percent}%;` })),
                    h('span', { class: 'share-count' }, share.count),
                  ),
                ),
              ),
            ]),
        session.signedIn.get() === null
          ? h('p', { class: 'sign-in-to-review', 'data-testid': 'sign-in-to-review' }, 'Sign in to rate this product. ', h('a', { href: '/login' }, 'Sign in'))
          : reviewForm(product, reviews, posted),
      ),
      h('ol', { class: 'review-list' }, ...reviews.reviews.map(reviewItem)),
    ),
  );
  return section;
}

function reviewItem(review: Review): HTMLElement {
  return h('li', { 'data-testid': 'review' },
    h('div', { class: 'review-head' }, stars(review.rating), h('strong', { class: 'author' }, review.author)),
    review.comment === '' ? null : h('p', { class: 'comment' }, review.comment),
    h('p', { class: 'posted' }, postedOn(review.postedAt)),
  );
}

function reviewForm(product: Product, reviews: ProductReviews, posted: (next: ProductReviews) => void): HTMLElement {
  const drafts = reviewDraftsInTheBrowser();
  const comment = h('textarea', { id: 'review-comment', rows: 3, placeholder: 'What did you like? What could be better?' }) as HTMLTextAreaElement;
  comment.addEventListener('input', () => void drafts.keep(product.sku, comment.value));
  void drafts.commentFor(product.sku).then((draft) => {
    if (comment.value === '') comment.value = draft;
  });
  const submit = h('button', { type: 'submit', class: 'primary', disabled: true }, 'Post my review') as HTMLButtonElement;
  const chosen = (): number => Number((form.querySelector('input[name="rating"]:checked') as HTMLInputElement | null)?.value ?? 0);
  const form = h('form', { class: 'review-form', 'data-testid': 'review-form', novalidate: true },
    h('h4', {}, 'Rate this product'),
    h('fieldset', { class: 'star-input', role: 'radiogroup' },
      h('legend', {}, 'Your rating'),
      ...STAR_VALUES.map((value) =>
        h('label', { class: 'star' },
          h('input', { type: 'radio', name: 'rating', value, 'aria-label': value === 1 ? '1 star' : `${value} stars` }),
          h('span', { 'aria-hidden': 'true' }, '★'),
        ),
      ),
    ),
    h('label', { for: 'review-comment' }, 'Your comment (optional)'),
    comment,
    submit,
  );
  form.addEventListener('change', () => {
    submit.disabled = chosen() === 0;
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const rating = chosen();
    if (!isStars(rating)) return;
    submit.disabled = true;
    const result = await postReview(session.token(), product.sku, { rating, comment: comment.value.trim() });
    if (!result.ok) {
      submit.disabled = false;
      toaster.error('Your review could not be posted, try again');
      return;
    }
    toaster.success('Thanks for your review');
    await drafts.discard(product.sku);
    posted(withPostedReview(reviews, result.body));
  });
  return form;
}
