import { describe, expect, it } from 'vitest';

import { signToken } from '../../../shared/src/tokens.ts';
import { routeRequest } from '../../src/routes.ts';
import { blueMug, InMemoryCatalog, InMemoryReviews, KnownCustomers, RecordingPublisher } from './in-memory-catalog.ts';

const authSecret = 'secret';
const asMerchandiser = `Bearer ${signToken({ kind: 'merchandiser', sub: 'mia@staff.demo-shop.test' }, authSecret)}`;
const asCustomer = `Bearer ${signToken({ kind: 'customer', sub: 'alice@demo-shop.test' }, authSecret)}`;

async function catalogue(customers = new KnownCustomers({ [asCustomer]: 'Alice Martin' })) {
  const catalog = new InMemoryCatalog();
  const reviews = new InMemoryReviews();
  await catalog.insert(blueMug);
  await catalog.insert({ ...blueMug, sku: 'mug-draft', status: 'DRAFT' });
  await catalog.insert({ ...blueMug, sku: 'mug-old', status: 'WITHDRAWN' });
  const dependencies = { products: catalog, history: catalog, events: new RecordingPublisher(), reviews, customers, now: () => Date.UTC(2026, 9, 10), authSecret };
  const call = (method: string, path: string, authorization?: string, body?: unknown) =>
    routeRequest({ method, path, authorization, body }, dependencies);
  return { catalog, reviews, customers, call };
}

describe('the reviews of a product', () => {
  it('records a customer\'s review under the first name customers gives, and shows it to anyone', async () => {
    const { call, reviews } = await catalogue();

    expect(await call('POST', '/products/mug-blue/reviews', asCustomer, { rating: 4, comment: ' Sturdy. ' })).toEqual({
      status: 201,
      body: { author: 'Alice', rating: 4, comment: 'Sturdy.', postedAt: '2026-10-10' },
    });
    expect(reviews.reviews[0]?.customer).toBe('alice@demo-shop.test');
    expect(await call('GET', '/products/mug-blue/reviews')).toEqual({
      status: 200,
      body: { ratings: { '1': 0, '2': 0, '3': 0, '4': 1, '5': 0 }, reviews: [{ author: 'Alice', rating: 4, comment: 'Sturdy.', postedAt: '2026-10-10' }] },
    });
  });

  it('refuses a visitor with 401 and a merchandiser with 403, without asking customers', async () => {
    const { call, customers } = await catalogue();
    expect((await call('POST', '/products/mug-blue/reviews', undefined, { rating: 4 })).status).toBe(401);
    expect((await call('POST', '/products/mug-blue/reviews', asMerchandiser, { rating: 4 })).status).toBe(403);
    expect(customers.asked).toEqual([]);
  });

  it.each(['mug-draft', 'mug-none'])('answers 404 for the reviews of %s, not on sale, without asking customers', async (sku) => {
    const { call, customers } = await catalogue();
    expect((await call('GET', `/products/${sku}/reviews`)).status).toBe(404);
    expect((await call('POST', `/products/${sku}/reviews`, asCustomer, { rating: 4 })).status).toBe(404);
    expect(customers.asked).toEqual([]);
  });

  it('refuses a rating outside one to five stars with 400', async () => {
    const { call } = await catalogue();
    expect((await call('POST', '/products/mug-blue/reviews', asCustomer, { rating: 6 })).status).toBe(400);
  });

  it('answers 401 when customers no longer knows the customer, 503 when it cannot answer, and records nothing', async () => {
    const forgotten = await catalogue(new KnownCustomers({}));
    expect((await forgotten.call('POST', '/products/mug-blue/reviews', asCustomer, { rating: 4 })).status).toBe(401);
    const down = await catalogue(new KnownCustomers({}, false));
    expect((await down.call('POST', '/products/mug-blue/reviews', asCustomer, { rating: 4 })).status).toBe(503);
    expect([...forgotten.reviews.reviews, ...down.reviews.reviews]).toEqual([]);
  });
});

describe('the photos and the description of a product', () => {
  it('shows every photo, the main one apart, and the description', async () => {
    const { call, catalog } = await catalogue();
    await catalog.insert({ ...blueMug, sku: 'lamp', images: ['/a.webp', '/b.webp'], description: 'Warm light.' });
    expect((await call('GET', '/products/lamp')).body).toMatchObject({ image: '/a.webp', images: ['/a.webp', '/b.webp'], description: 'Warm light.' });
  });

  it('shows none of them for a product that has none', async () => {
    const { call } = await catalogue();
    expect(Object.keys((await call('GET', '/products/mug-blue')).body as object)).toEqual(['sku', 'name', 'category', 'price', 'status']);
  });
});

describe('the catalog HTTP routes', () => {
  it('answers the health probe', async () => {
    const { call } = await catalogue();
    expect(await call('GET', '/health')).toEqual({ status: 200, body: { status: 'UP' } });
  });

  it('shows a product on sale to anyone', async () => {
    const { call } = await catalogue();
    expect(await call('GET', '/products/mug-blue')).toEqual({ status: 200, body: blueMug });
  });

  it.each(['mug-draft', 'mug-old', 'mug-none'])('answers 404 for %s, not on sale', async (sku) => {
    const { call } = await catalogue();
    expect((await call('GET', `/products/${sku}`)).status).toBe(404);
  });

  it('lists only the products on sale in a category', async () => {
    const { call } = await catalogue();
    expect(await call('GET', '/categories/mugs/products')).toEqual({ status: 200, body: [blueMug] });
  });

  it('lets a merchandiser create, publish, reprice and withdraw a product', async () => {
    const { catalog, call } = await catalogue();

    expect((await call('POST', '/products', asMerchandiser, { sku: 'mug-green', name: 'Green mug', category: 'mugs', price: 990 })).status).toBe(201);
    expect((await call('POST', '/products/mug-green/publish', asMerchandiser)).status).toBe(200);
    expect((await call('PUT', '/products/mug-green/price', asMerchandiser, { price: 1090 })).status).toBe(200);
    expect((await call('POST', '/products/mug-green/withdraw', asMerchandiser)).status).toBe(200);
    expect(catalog.products.get('mug-green')).toMatchObject({ price: 1090, status: 'WITHDRAWN' });
  });

  it('answers 409 to a SKU already used and 400 to a price of zero', async () => {
    const { call } = await catalogue();

    expect((await call('POST', '/products', asMerchandiser, { ...blueMug })).status).toBe(409);
    expect((await call('PUT', '/products/mug-blue/price', asMerchandiser, { price: 0 })).status).toBe(400);
  });

  it('answers 404 when the product to change does not exist', async () => {
    const { call } = await catalogue();
    expect((await call('PUT', '/products/mug-none/price', asMerchandiser, { price: 100 })).status).toBe(404);
    expect((await call('POST', '/products/mug-none/withdraw', asMerchandiser)).status).toBe(404);
  });

  it('refuses a change with 401 without a token and 403 to anyone but a merchandiser', async () => {
    const { catalog, call } = await catalogue();

    expect((await call('PUT', '/products/mug-blue/price', undefined, { price: 100 })).status).toBe(401);
    expect((await call('PUT', '/products/mug-blue/price', asCustomer, { price: 100 })).status).toBe(403);
    expect((await call('POST', '/products/mug-blue/withdraw', asCustomer)).status).toBe(403);
    expect(catalog.products.get('mug-blue')).toEqual(blueMug);
  });
});
