import type { Product, ProductStatus } from '../catalog-api';
import { isStars, type ProductReviews } from '../reviews-api';
import type { DemoDatabase, DemoProduct } from './database';
import { json, refused, type DemoCall, type DemoResponse, type DemoService } from './http';
import { accountOf } from './tokens';

/** What a customer sees of a product: never its stock nor its state. */
function onShelf(product: DemoProduct): Product {
  const { sku, name, category, price, image, images, description } = product;
  return { sku, name, category, price, ...(image === undefined ? {} : { image }), ...(images === undefined ? {} : { images }), ...(description === undefined ? {} : { description }) };
}

function managed(product: DemoProduct) {
  return { ...onShelf(product), status: product.status };
}

const productNamed = (database: DemoDatabase, sku: string | undefined) => database.products.find((product) => product.sku === sku);

function productsIn({ params, database }: DemoCall): DemoResponse {
  return json(200, database.products.filter((product) => product.category === params['category'] && product.status === 'ON_SALE').map(onShelf));
}

function productBySku({ params, database }: DemoCall): DemoResponse {
  const product = productNamed(database, params['sku']);
  return product?.status === 'ON_SALE' ? json(200, onShelf(product)) : refused(404, 'Not on sale.');
}

/** Managing the catalog is for merchandisers: a customer is turned away, a visitor asked to sign in. */
function merchandiserRefusal({ request, database }: DemoCall): DemoResponse | null {
  const account = accountOf(database, request.token);
  if (account === null) return refused(401, 'Sign in first.');
  return account.kind === 'merchandiser' ? null : refused(403, 'Only a merchandiser manages the catalog.');
}

function createProduct(call: DemoCall): DemoResponse {
  const refusal = merchandiserRefusal(call);
  if (refusal !== null) return refusal;
  const { sku, name, category, price } = (call.request.body ?? {}) as Record<string, unknown>;
  if (typeof sku !== 'string' || sku.trim() === '' || typeof name !== 'string' || name.trim() === '' || typeof category !== 'string' || !Number.isInteger(price) || (price as number) <= 0) {
    return refused(400, 'A product needs a SKU, a name, a category and a price in cents.');
  }
  if (productNamed(call.database, sku.trim()) !== undefined) return refused(409, 'This SKU is taken.');
  const product: DemoProduct = { sku: sku.trim(), name: name.trim(), category, price: price as number, status: 'DRAFT', available: 0 };
  call.database.products.push(product);
  return json(201, managed(product));
}

function reprice(call: DemoCall): DemoResponse {
  const refusal = merchandiserRefusal(call);
  if (refusal !== null) return refusal;
  const product = productNamed(call.database, call.params['sku']);
  if (product === undefined) return refused(404, 'No such product.');
  const { price } = (call.request.body ?? {}) as { price?: unknown };
  if (!Number.isInteger(price) || (price as number) <= 0) return refused(400, 'A price is a number of cents.');
  product.price = price as number;
  return json(200, managed(product));
}

/** catalog publishes and withdraws; it never puts a product back to draft. */
function moveTo(status: ProductStatus, allowedFrom: readonly ProductStatus[]) {
  return (call: DemoCall): DemoResponse => {
    const refusal = merchandiserRefusal(call);
    if (refusal !== null) return refusal;
    const product = productNamed(call.database, call.params['sku']);
    if (product === undefined) return refused(404, 'No such product.');
    if (!allowedFrom.includes(product.status)) return refused(409, `The product is ${product.status}.`);
    product.status = status;
    return json(200, managed(product));
  };
}

function reviewsEntry(database: DemoDatabase, sku: string) {
  let found = database.reviews.find((candidate) => candidate.sku === sku);
  if (found === undefined) {
    found = { sku, entry: { earlierRatings: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 }, reviews: [] } };
    database.reviews.push(found);
  }
  return found.entry;
}

/** The ratings counted: those given before the demo, and those of every review written since. */
export function reviewsOf(database: DemoDatabase, sku: string): ProductReviews {
  const entry = reviewsEntry(database, sku);
  const ratings = { ...entry.earlierRatings };
  for (const review of entry.reviews) ratings[`${review.rating}`] += 1;
  return { ratings, reviews: entry.reviews };
}

function productReviews({ params, database }: DemoCall): DemoResponse {
  const product = productNamed(database, params['sku']);
  return product === undefined ? refused(404, 'No such product.') : json(200, reviewsOf(database, product.sku));
}

function postReview({ request, params, database, now }: DemoCall): DemoResponse {
  const account = accountOf(database, request.token);
  if (account === null) return refused(401, 'Sign in to review a product.');
  const product = productNamed(database, params['sku']);
  if (product === undefined) return refused(404, 'No such product.');
  const { rating, comment } = (request.body ?? {}) as { rating?: unknown; comment?: unknown };
  if (typeof rating !== 'number' || !isStars(rating)) return refused(400, 'A rating is from one to five stars.');
  const review = { author: account.name.split(' ')[0] ?? account.name, rating, comment: typeof comment === 'string' ? comment.trim() : '', postedAt: new Date(now).toISOString().slice(0, 10) };
  reviewsEntry(database, product.sku).reviews.unshift(review);
  return json(201, review);
}

export const catalogService: DemoService = [
  { method: 'GET', pattern: '/categories/:category/products', handle: productsIn },
  { method: 'GET', pattern: '/products/:sku', handle: productBySku },
  { method: 'POST', pattern: '/products', handle: createProduct },
  { method: 'PUT', pattern: '/products/:sku/price', handle: reprice },
  { method: 'POST', pattern: '/products/:sku/publish', handle: moveTo('ON_SALE', ['DRAFT', 'WITHDRAWN']) },
  { method: 'POST', pattern: '/products/:sku/withdraw', handle: moveTo('WITHDRAWN', ['ON_SALE']) },
  { method: 'GET', pattern: '/products/:sku/reviews', handle: productReviews },
  { method: 'POST', pattern: '/products/:sku/reviews', handle: postReview },
];
