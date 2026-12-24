import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Product } from '../../../../common/src/catalog-api';
import { isStars, postedOn, postReview, ratingSummary, reviewCountLabel, STAR_VALUES, withPostedReview, type ProductReviews } from '../../../../common/src/reviews-api';
import { reviewDraftsInTheBrowser } from '../../../../common/src/review-drafts';
import { Session } from '../session.service';
import { Toaster } from '../toaster.service';
import { StarsComponent } from './stars.component';

/**
 * The reviews of a product, and the form to rate it for a signed-in customer. `reviews` is null when catalog could
 * not give them: the page says so and offers no form, a rating would land nowhere.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'section[data-testid=reviews]',
  standalone: true,
  imports: [RouterLink, StarsComponent],
  host: { class: 'reviews', 'aria-labelledby': 'reviews-title' },
  template: `
    <h3 id="reviews-title">Reviews</h3>
    @if (reviews(); as shown) {
      <div class="reviews-layout">
        <div class="reviews-overview">
          @if (summary().count === 0) {
            <p class="no-reviews" data-testid="no-reviews">No reviews yet. Be the first to rate it.</p>
          } @else {
            <p class="average" data-testid="review-summary"><strong class="value">{{ summary().average }}</strong><span class="stars" [rating]="summary().average"></span><span class="count">{{ countLabel() }}</span></p>
            <ul class="distribution">
              @for (share of summary().shares; track share.stars) {
                <li data-testid="rating-share"><span class="stars-label">{{ share.stars }} ★</span><span class="bar"><i [style.width.%]="share.percent"></i></span><span class="share-count">{{ share.count }}</span></li>
              }
            </ul>
          }
          @if (session.signedIn() === null) {
            <p class="sign-in-to-review" data-testid="sign-in-to-review">Sign in to rate this product. <a routerLink="/login">Sign in</a></p>
          } @else {
            <form class="review-form" data-testid="review-form" novalidate #reviewForm (change)="chosen.set(ratingIn(reviewForm))" (submit)="$event.preventDefault(); post(shown, reviewForm, comment.value)">
              <h4>Rate this product</h4>
              <fieldset class="star-input" role="radiogroup">
                <legend>Your rating</legend>
                @for (value of starValues; track value) {
                  <label class="star"><input type="radio" name="rating" [value]="value" [attr.aria-label]="value === 1 ? '1 star' : value + ' stars'" /><span aria-hidden="true">★</span></label>
                }
              </fieldset>
              <label for="review-comment">Your comment (optional)</label>
              <textarea id="review-comment" rows="3" placeholder="What did you like? What could be better?" #comment (input)="keepDraft(comment.value)"></textarea>
              <button type="submit" class="primary" [disabled]="chosen() === 0 || posting()">Post my review</button>
            </form>
          }
        </div>
        <ol class="review-list">
          @for (review of shown.reviews; track $index) {
            <li data-testid="review">
              <div class="review-head"><span class="stars" [rating]="review.rating"></span><strong class="author">{{ review.author }}</strong></div>
              @if (review.comment !== '') {
                <p class="comment">{{ review.comment }}</p>
              }
              <p class="posted">{{ day(review.postedAt) }}</p>
            </li>
          }
        </ol>
      </div>
    } @else {
      <p class="empty" data-testid="reviews-error">The reviews could not be loaded.</p>
    }
  `,
})
export class ReviewsComponent {
  readonly session = inject(Session);
  private readonly toaster = inject(Toaster);

  readonly product = input.required<Product>();
  readonly reviews = input.required<ProductReviews | null>();
  readonly posted = output<ProductReviews>();

  readonly starValues = STAR_VALUES;
  readonly chosen = signal(0);
  readonly posting = signal(false);
  readonly summary = computed(() => ratingSummary(this.reviews()?.ratings ?? { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 }));
  readonly countLabel = computed(() => reviewCountLabel(this.summary().count));
  private readonly drafts = reviewDraftsInTheBrowser();
  private readonly comment = viewChild<ElementRef<HTMLTextAreaElement>>('comment');

  constructor() {
    effect(() => {
      const field = this.comment()?.nativeElement;
      if (field === undefined) return;
      void this.drafts.commentFor(this.product().sku).then((draft) => {
        if (field.value === '') field.value = draft;
      });
    });
  }

  keepDraft(comment: string): void {
    void this.drafts.keep(this.product().sku, comment);
  }

  ratingIn(form: HTMLFormElement): number {
    return Number((form.querySelector('input[name="rating"]:checked') as HTMLInputElement | null)?.value ?? 0);
  }

  async post(current: ProductReviews, form: HTMLFormElement, comment: string): Promise<void> {
    const rating = this.chosen();
    if (!isStars(rating)) return;
    this.posting.set(true);
    const result = await postReview(this.session.token(), this.product().sku, { rating, comment: comment.trim() });
    this.posting.set(false);
    if (!result.ok) {
      this.toaster.error('Your review could not be posted, try again');
      return;
    }
    this.toaster.success('Thanks for your review');
    await this.drafts.discard(this.product().sku);
    form.reset();
    this.chosen.set(0);
    this.posted.emit(withPostedReview(current, result.body));
  }

  day(postedAt: string): string {
    return postedOn(postedAt);
  }
}
