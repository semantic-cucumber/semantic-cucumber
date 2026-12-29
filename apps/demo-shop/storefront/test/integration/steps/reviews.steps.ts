import { postReview } from '../semantics/domains/catalog/use-cases';
import { Given, Then, When, within } from '@semantic-cucumber/cucumber';
import { ProductPage } from '../semantics/pages/product.page';
import { catalog } from '../semantics/systems/catalog';

const NO_RATINGS = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };

// The table holds every review: catalog counts their ratings, which the page averages.
Given.Fact('catalog has these reviews of {sku:string}:').applyIn(catalog.productReviews, (productReviews, { sku, table }) => {
  const reviews = table.hashes().map((row) => ({ author: row['author'], rating: Number(row['rating']), comment: row['comment'] ?? '', postedAt: row['posted'] }));
  const ratings = reviews.reduce<Record<string, number>>((counted, review) => ({ ...counted, [review.rating]: (counted[review.rating] ?? 0) + 1 }), { ...NO_RATINGS });
  return productReviews.whenParams({ sku }).succeedsWith(200, { ratings, reviews });
});
Given.Fact('catalog has no review of {sku:string}').applyIn(catalog.productReviews, (productReviews, { sku }) =>
  productReviews.whenParams({ sku }).succeedsWith(200, { ratings: NO_RATINGS, reviews: [] }),
);
Given.Fact('catalog publishes the review of {sku:string} by {author:string}: {rating:int} stars, {comment:string}')
  .applyIn(
    catalog.postReview,
    (postReview, { sku, author, rating, comment }) => postReview.whenParams({ sku }).succeedsWith(201, { author, rating, comment, postedAt: '2026-10-10' }),
  );
Given.Fact('catalog cannot publish a review').applyIn(catalog.postReview, (postReview) => postReview.failsWith(503, { error: 'A partner is unavailable' }));

When.ActorInteractsWithUI('the {customer} gives it {rating:int} stars', ({ customer, rating }) => customer.choose(ProductPage.rating, String(rating)));
When.ActorInteractsWithUI('the {customer} comments {comment:string}', ({ customer, comment }) => customer.fill(ProductPage.comment, comment));
When.ActorPerforms('the {customer} posts a review of {sku:string}: {rating:int} stars, {comment:string}', ({ customer, sku, rating, comment }) =>
  customer.performs(postReview, { sku, rating, comment }),
);
When.ActorPerforms('the {customer} posts a review of {sku:string}: {rating:int} stars, no comment', ({ customer, sku, rating }) =>
  customer.performs(postReview, { sku, rating }),
);

Then.Fact('the product is rated {average:string} from {count:string}').shown(ProductPage.reviewSummary, within('5s'), (rows, { average, count }) =>
  rows.should.contain({ average, count }),
);
Then.Fact('the ratings are shared as:').shown(ProductPage.ratingShares, within('5s'), (rows, { table }) => rows.should.contain(table));
Then.Fact('the first review is by {author:string}, {rating:string}: {comment:string}').shown(ProductPage.reviews, within('5s'), (rows, { author, rating, comment }) =>
  rows.slice(0, 1).should.contain({ author, rating, comment }),
);
Then.Fact('the product has no review yet').shown(ProductPage.noReviews, within('5s'));
Then.Fact('signing in is asked before rating').shown(ProductPage.signInToReview, within('5s'));
Then.Fact('the review cannot be posted yet').shown(ProductPage.postReview, within('5s'), (button) => button.should.beDisabled());
Then.Fact('the review can be posted').shown(ProductPage.postReview, within('5s'), (button) => button.should.beEnabled());
Then.Fact('the rating given is {rating:int} stars').shown(ProductPage.rating, within('5s'), (group, { rating }) => group.should.haveChosen(String(rating)));
Then.Fact('the comment {comment:string} is still there').shown(ProductPage.comment, within('5s'), (field, { comment }) =>
  field.should.match({ value: comment }),
);

Then.Fact('catalog received a review of {sku:string}: {rating:int} stars, {comment:string}').requested(catalog.postReview, within('5s'), (calls, { sku, rating, comment }) =>
  calls.should.contain({ params: { sku }, body: { rating, comment } }),
);
