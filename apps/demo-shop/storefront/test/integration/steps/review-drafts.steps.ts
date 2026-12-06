import { Given, Then, within } from '@semantic-cucumber/cucumber';
import { shopDatabase } from '../semantics/storage';

Given.Fact('the customer started a review of {sku:string} saying {comment:string}').applyIn(shopDatabase, (database, { sku, comment }) =>
  database.stores.reviewDrafts.write([{ sku, comment }]),
);

Then.Fact('the browser keeps the review of {sku:string} started as {comment:string}').changedIn(shopDatabase.stores.reviewDrafts, within('5s'), (drafts, { sku, comment }) =>
  drafts.should.contain({ sku, comment }),
);
Then.Fact('the browser keeps no review of {sku:string} started').changedIn(shopDatabase.stores.reviewDrafts, within('5s'), (drafts, { sku }) =>
  drafts.where({ sku }).should.beEmpty(),
);
