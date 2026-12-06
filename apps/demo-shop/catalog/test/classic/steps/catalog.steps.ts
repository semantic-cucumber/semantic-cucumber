import assert from 'node:assert/strict';

import { Given, Then, When, type DataTable } from '@cucumber/cucumber';

import type { ProductDocument } from '../support/catalog-database';
import type { CatalogWorld } from '../support/catalog-world';
import { testInfrastructure } from '../support/test-infrastructure';
import { waitUntil } from '../support/wait-until';

type ProductView = { sku: string; price: number; image?: string; images?: string[]; description?: string };
type ReviewsView = { ratings: Record<string, number>; reviews: { author: string }[] };

/** A price as a phrase writes it (12.90) in the cents the catalogue keeps (1290). */
function centsOf(price: number): number {
  return Math.round(price * 100);
}

async function productChange(world: CatalogWorld, sku: string): Promise<{ before?: ProductDocument; after?: ProductDocument }> {
  const bySku = (products: ProductDocument[]) => products.find((product) => product.sku === sku);
  return { before: bySku(world.documentsBeforeRequest().products), after: bySku((await world.readDocuments()).products) };
}

async function announcement(description: string, matches: (event: { type: string; payload: Record<string, unknown> }) => boolean): Promise<void> {
  const { catalogEvents } = testInfrastructure();
  await waitUntil(() => catalogEvents.received.some(matches), description);
}

function stubProfile(response: { status: number; jsonBody?: unknown }): Promise<void> {
  return testInfrastructure().wireMock.stub({ method: 'GET', urlPath: '/customers/me' }, response);
}

Given('{word} is a merchandiser', function (this: CatalogWorld, name: string) {
  this.introduce(name, 'merchandiser');
});

Given('{word} is a customer', function (this: CatalogWorld, name: string) {
  this.introduce(name, 'customer');
});

Given('the catalogue holds {string} on sale at {float} in {string}', async (sku: string, price: number, category: string) => {
  await testInfrastructure().database.holds({ sku, category, priceInCents: centsOf(price), status: 'ON_SALE' });
});

Given('the catalogue holds {string} as a draft at {float} in {string}', async (sku: string, price: number, category: string) => {
  await testInfrastructure().database.holds({ sku, category, priceInCents: centsOf(price), status: 'DRAFT' });
});

Given('the catalogue holds {string} withdrawn at {float} in {string}', async (sku: string, price: number, category: string) => {
  await testInfrastructure().database.holds({ sku, category, priceInCents: centsOf(price), status: 'WITHDRAWN' });
});

Given(
  'the catalogue holds {string} on sale at {float} in {string}, with the photos {string} and the description {string}',
  async (sku: string, price: number, category: string, images: string, description: string) => {
    await testInfrastructure().database.holds({ sku, category, priceInCents: centsOf(price), status: 'ON_SALE', images: images.split(', '), description });
  },
);

Given('{string} has these reviews:', async (sku: string, table: DataTable) => {
  for (const review of table.hashes()) {
    await testInfrastructure().database.hasReview({
      sku,
      customer: `${review['author']!.toLowerCase()}@demo-shop.test`,
      author: review['author']!,
      rating: Number(review['rating']),
      comment: review['comment'] ?? '',
      postedAt: review['postedAt']!,
    });
  }
});

Given('customers knows the customer as {string}', async (name: string) => {
  await stubProfile({ status: 200, jsonBody: { name } });
});

Given("the customer's account no longer exists", async () => {
  await stubProfile({ status: 401, jsonBody: { error: 'unknown' } });
});

Given('customers is unavailable', async () => {
  await stubProfile({ status: 503, jsonBody: { error: 'unavailable' } });
});

When('(the ){word} browses the {string} category', async function (this: CatalogWorld, actor: string, category: string) {
  await this.requestAs(actor, 'GET', `/categories/${encodeURIComponent(category)}/products`);
});

When('(the ){word} reads the product {string}', async function (this: CatalogWorld, actor: string, sku: string) {
  await this.requestAs(actor, 'GET', `/products/${sku}`);
});

When('(the ){word} reads the reviews of {string}', async function (this: CatalogWorld, actor: string, sku: string) {
  await this.requestAs(actor, 'GET', `/products/${sku}/reviews`);
});

When('(the ){word} rates {string} {int} stars, saying {string}', async function (this: CatalogWorld, actor: string, sku: string, rating: number, comment: string) {
  await this.requestAs(actor, 'POST', `/products/${sku}/reviews`, { rating, comment });
});

When(
  '(the ){word} creates the product {string} named {string} in {string} at {float}',
  async function (this: CatalogWorld, actor: string, sku: string, name: string, category: string, price: number) {
    await this.requestAs(actor, 'POST', '/products', { sku, name, category, price: centsOf(price) });
  },
);

When('(the ){word} puts {string} on sale', async function (this: CatalogWorld, actor: string, sku: string) {
  await this.requestAs(actor, 'POST', `/products/${sku}/publish`);
});

When('(the ){word} changes the price of {string} to {float}', async function (this: CatalogWorld, actor: string, sku: string, price: number) {
  await this.requestAs(actor, 'PUT', `/products/${sku}/price`, { price: centsOf(price) });
});

When('(the ){word} withdraws {string} from sale', async function (this: CatalogWorld, actor: string, sku: string) {
  await this.requestAs(actor, 'POST', `/products/${sku}/withdraw`);
});

Then('(the ){word} receives {int}', function (this: CatalogWorld, _actor: string, status: number) {
  assert.equal(this.response().status, status, `Body: ${JSON.stringify(this.response().body)}`);
});

Then('(the ){word} is shown only {string}', function (this: CatalogWorld, _actor: string, sku: string) {
  assert.deepStrictEqual((this.response().body as ProductView[]).map((product) => product.sku), [sku]);
});

Then('(the ){word} is shown the price {float}', function (this: CatalogWorld, _actor: string, price: number) {
  assert.equal((this.response().body as ProductView).price, centsOf(price));
});

Then('(the ){word} is shown the photos {string}, the first as the main one', function (this: CatalogWorld, _actor: string, images: string) {
  const product = this.response().body as ProductView;
  const photos = images.split(', ');
  assert.deepStrictEqual([product.image, product.images], [photos[0], photos]);
});

Then('(the ){word} is shown the description {string}', function (this: CatalogWorld, _actor: string, description: string) {
  assert.equal((this.response().body as ProductView).description, description);
});

Then('(the ){word} is shown {int} rating(s) of {int} stars', function (this: CatalogWorld, _actor: string, count: number, stars: number) {
  assert.equal((this.response().body as ReviewsView).ratings[String(stars)], count);
});

Then('(the ){word} is shown the review of {string} first', function (this: CatalogWorld, _actor: string, author: string) {
  assert.equal((this.response().body as ReviewsView).reviews[0]?.author, author);
});

// Named by the first name customers gives for the token catalog forwarded, never by what the request says.
Then('a review of {string} by {string} giving {int} stars is recorded', async function (this: CatalogWorld, sku: string, author: string, rating: number) {
  const reviews = (await this.readDocuments()).reviews;
  const created = reviews.slice(this.documentsBeforeRequest().reviews.length);
  assert.ok(
    created.some((review) => review.sku === sku && review.author === author && review.rating === rating),
    `No review of ${sku} by ${author} giving ${rating} stars among ${JSON.stringify(created)}`,
  );
});

Then('no review is recorded', async function (this: CatalogWorld) {
  assert.deepStrictEqual((await this.readDocuments()).reviews, this.documentsBeforeRequest().reviews);
});

Then('the product {string} is recorded as a draft at {float}', async function (this: CatalogWorld, sku: string, price: number) {
  const { before, after } = await productChange(this, sku);
  assert.equal(before, undefined);
  assert.deepStrictEqual([after?.price, after?.status], [centsOf(price), 'DRAFT']);
});

Then('no product is changed', async function (this: CatalogWorld) {
  assert.deepStrictEqual((await this.readDocuments()).products, this.documentsBeforeRequest().products);
});

Then('the product {string} goes from {string} to {string}', async function (this: CatalogWorld, sku: string, from: string, to: string) {
  const { before, after } = await productChange(this, sku);
  assert.deepStrictEqual([before?.status, after?.status], [from, to]);
});

Then('the price of {string} goes from {float} to {float}', async function (this: CatalogWorld, sku: string, from: number, to: number) {
  const { before, after } = await productChange(this, sku);
  assert.deepStrictEqual([before?.price, after?.price], [centsOf(from), centsOf(to)]);
});

// catalog publishes before answering, but the suite's consumer receives the message a little later.
Then('catalog announces that the price of {string} is now {float}', async (sku: string, price: number) => {
  await announcement(`catalog announces the new price of ${sku}`, (event) =>
    event.type === 'PriceChanged' && event.payload['sku'] === sku && event.payload['price'] === centsOf(price),
  );
});

Then('catalog announces that {string} is withdrawn', async (sku: string) => {
  await announcement(`catalog announces ${sku} withdrawn`, (event) => event.type === 'ProductWithdrawn' && event.payload['sku'] === sku);
});
