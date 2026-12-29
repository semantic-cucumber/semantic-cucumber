import { Given, immediately, Then, When, within } from '@semantic-cucumber/cucumber';
import { centsOf } from '../semantics/domains/catalog/prices';
import { browseCategory, changePrice, createProduct, putOnSale, readProduct, readReviews, reviewProduct, withdrawProduct } from '../semantics/domains/catalog/use-cases';
import { catalogDb, type ProductDocument } from '../semantics/domains/catalog/views/catalog.db';
import { customers } from '../semantics/systems/customers';
import { catalogEvents } from '../semantics/domains/catalog/views/catalog-events';

Given.Fact('the catalogue holds {sku:string} on sale at {price:float} in {category:string}').applyIn(catalogDb, (catalogDb, { sku, price, category }) =>
  catalogDb.holds({ sku, category, price, status: 'ON_SALE' }),
);

Given.Fact('the catalogue holds {sku:string} as a draft at {price:float} in {category:string}').applyIn(catalogDb, (catalogDb, { sku, price, category }) =>
  catalogDb.holds({ sku, category, price, status: 'DRAFT' }),
);

Given.Fact('the catalogue holds {sku:string} withdrawn at {price:float} in {category:string}').applyIn(catalogDb, (catalogDb, { sku, price, category }) =>
  catalogDb.holds({ sku, category, price, status: 'WITHDRAWN' }),
);

Given.Fact('the catalogue holds {sku:string} on sale at {price:float} in {category:string}, with the photos {images:string} and the description {description:string}')
  .applyIn(
    catalogDb,
    (catalogDb, { sku, price, category, images, description }) => catalogDb.holds({ sku, category, price, status: 'ON_SALE', images: images.split(', '), description }),
  );

Given.Fact('{sku:string} has these reviews:').applyIn(catalogDb, (catalogDb, { sku, table }) =>
  catalogDb.collections.reviews.insert(table, {
    defaults: (review) => ({ sku, customer: `${(review.author ?? '').toLowerCase()}@demo-shop.test` }),
  }),
);

Given.Fact('customers knows the customer as {name:string}').applyIn(customers.readProfile, (readProfile, { name }) => readProfile.succeedsWith(200, { name }));

Given.Fact("the customer's account no longer exists").applyIn(customers.readProfile, (readProfile) => readProfile.failsWith(401));

Given.Fact('customers is unavailable').applyIn(customers, (customers) => customers.unavailable());

When.ActorPerforms('(the ){actor} browses the {category:string} category', ({ actor, category }) => actor.performs(browseCategory, { category }));

When.ActorPerforms('(the ){actor} reads the product {sku:string}', ({ actor, sku }) => actor.performs(readProduct, { sku }));

When.ActorPerforms('(the ){actor} reads the reviews of {sku:string}', ({ actor, sku }) => actor.performs(readReviews, { sku }));

When.ActorPerforms('(the ){actor} rates {sku:string} {rating:int} stars, saying {comment:string}', ({ actor, sku, rating, comment }) =>
  actor.performs(reviewProduct, { sku, rating, comment }),
);

When.ActorPerforms('(the ){actor} creates the product {sku:string} named {name:string} in {category:string} at {price:float}', 
  ({ actor, sku, name, category, price }) => actor.performs(createProduct, { product: { sku, name, category, price: centsOf(price) } }),
);

When.ActorPerforms('(the ){actor} puts {sku:string} on sale', ({ actor, sku }) => actor.performs(putOnSale, { sku }));

When.ActorPerforms('(the ){actor} changes the price of {sku:string} to {price:float}', ({ actor, sku, price }) =>
  actor.performs(changePrice, { sku, price: centsOf(price) }),
);

When.ActorPerforms('(the ){actor} withdraws {sku:string} from sale', ({ actor, sku }) => actor.performs(withdrawProduct, { sku }));

Then.HttpStatus('(the ){actor} receives {int}');

Then.Result('(the ){actor} is shown only {sku:string}').of(browseCategory, (result, { sku }) =>
  result.body.should.containExactly([{ sku }]),
);

Then.Result('(the ){actor} is shown the price {price:float}').of(readProduct, (result, { price }) =>
  result.body.should.match({ price: centsOf(price) }),
);

Then.Result('(the ){actor} is shown the photos {images:string}, the first as the main one').of(readProduct, (result, { images }) => {
  const photos = images.split(', ');
  result.body.should.match({ image: photos[0], images: photos });
});

Then.Result('(the ){actor} is shown the description {description:string}').of(readProduct, (result, { description }) =>
  result.body.should.match({ description }),
);

Then.Result('(the ){actor} is shown {count:int} rating(s) of {stars:int} stars').of(readReviews, (result, { count, stars }) =>
  result.body.ratings.should.match({ [`${stars}`]: count }),
);

Then.Result('(the ){actor} is shown the review of {author:string} first').of(readReviews, (result, { author }) =>
  result.body.reviews.slice(0, 1).should.containExactly([{ author }]),
);

// Named by the first name customers gives for the token catalog forwarded, never by what the request says.
Then.Fact('a review of {sku:string} by {author:string} giving {rating:int} stars is recorded')
  .createdIn(
    catalogDb.collections.reviews,
    (created, { sku, author, rating }) => created.should.contain({ sku, author, rating }),
  );

Then.Fact('no review is recorded').not.changedIn(catalogDb.collections.reviews, immediately());

Then.Fact('the product {sku:string} is recorded as a draft at {price:float}')
  .createdIn(
    catalogDb.collections.products,
    (created, { sku, price }) => created.should.contain({ sku, price: centsOf(price), status: 'DRAFT' }),
  );

Then.Fact('no product is changed').not.changedIn(catalogDb.collections.products, immediately());

Then.Fact('the product {sku:string} goes from {from:string} to {to:string}')
  .updatedIn(
    catalogDb.collections.products,
    (updated, { sku, from, to }) =>
      updated.should.contain({ before: { sku, status: from as ProductDocument['status'] }, after: { sku, status: to as ProductDocument['status'] } }),
  );

Then.Fact('the price of {sku:string} goes from {from:float} to {to:float}')
  .updatedIn(
    catalogDb.collections.products,
    (updated, { sku, from, to }) =>
      updated.should.contain({ before: { sku, price: centsOf(from) }, after: { sku, price: centsOf(to) } }),
  );

// catalog publishes before answering, but the suite's consumer receives the message a little later.
Then.Fact('catalog announces that the price of {sku:string} is now {price:float}')
  .sent(
    catalogEvents.topics.catalog,
    within('10s'),
    (published, { sku, price }) => published.should.contain({ type: 'PriceChanged', payload: { sku, price: centsOf(price) } }),
  );

Then.Fact('catalog announces that {sku:string} is withdrawn')
  .sent(
    catalogEvents.topics.catalog,
    within('10s'),
    (published, { sku }) => published.should.contain({ type: 'ProductWithdrawn', payload: { sku } }),
  );
