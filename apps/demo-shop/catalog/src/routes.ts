import type { JsonRequest, JsonResponse } from '../../shared/src/json-http-server.ts';
import { claimsOf } from '../../shared/src/tokens.ts';
import { changePrice, parsePriceChange } from './pricing.ts';
import { createProduct, parseProduct } from './product-creation.ts';
import { putOnSale, withdraw } from './product-lifecycle.ts';
import type { CatalogEventPublisher, PriceHistory, Product, ProductStore } from './product.ts';
import { CustomersUnavailableError, isReviewable, LATEST_REVIEWS, parseReview, reviewView, type CustomerDirectory, type ReviewStore } from './review.ts';
import { postReview } from './review-posting.ts';

export interface CatalogDependencies {
  readonly products: ProductStore;
  readonly history: PriceHistory;
  readonly events: CatalogEventPublisher;
  readonly reviews: ReviewStore;
  readonly customers: CustomerDirectory;
  readonly now: () => number;
  readonly authSecret: string;
}

const PRODUCT = /^\/products\/([^/]+)$/;
const PRODUCT_PRICE = /^\/products\/([^/]+)\/price$/;
const PRODUCT_TRANSITION = /^\/products\/([^/]+)\/(publish|withdraw)$/;
const CATEGORY_PRODUCTS = /^\/categories\/([^/]+)\/products$/;
const PRODUCT_REVIEWS = /^\/products\/([^/]+)\/reviews$/;

export async function routeRequest(request: JsonRequest, dependencies: CatalogDependencies): Promise<JsonResponse> {
  const { method, path } = request;
  if (method === 'GET' && path === '/health') return { status: 200, body: { status: 'UP' } };

  if (method === 'GET') {
    const product = PRODUCT.exec(path);
    if (product) return showProduct(dependencies, product[1]);
    const category = CATEGORY_PRODUCTS.exec(path);
    if (category) return { status: 200, body: (await dependencies.products.onSaleIn(decodeURIComponent(category[1]))).map(productView) };
    const reviews = PRODUCT_REVIEWS.exec(path);
    if (reviews) return showReviews(dependencies, reviews[1]);
  }
  const reviewing = method === 'POST' ? PRODUCT_REVIEWS.exec(path) : null;
  if (reviewing) return recordReview(request, dependencies, reviewing[1]);
  if (method === 'POST' && path === '/products') return asMerchandiser(request, dependencies, () => recordProduct(request, dependencies));

  const price = method === 'PUT' ? PRODUCT_PRICE.exec(path) : null;
  if (price) return asMerchandiser(request, dependencies, () => reprice(request, dependencies, price[1]));
  const transition = method === 'POST' ? PRODUCT_TRANSITION.exec(path) : null;
  if (transition) {
    const [, sku, step] = transition;
    return asMerchandiser(request, dependencies, () => (step === 'publish' ? publish(dependencies, sku) : retire(dependencies, sku)));
  }

  return { status: 404, body: { error: `No route for ${method} ${path}.` } };
}

// Only products on sale are shown: a draft is not ready, a withdrawn product is no longer sold.
async function showProduct(dependencies: CatalogDependencies, sku: string): Promise<JsonResponse> {
  const product = await dependencies.products.find(sku);
  if (product?.status !== 'ON_SALE') return { status: 404, body: { error: `No product ${sku} on sale.` } };
  return { status: 200, body: productView(product) };
}

async function recordProduct(request: JsonRequest, dependencies: CatalogDependencies): Promise<JsonResponse> {
  const parsed = parseProduct(request.body);
  if ('error' in parsed) return { status: 400, body: { error: parsed.error } };

  const outcome = await createProduct(parsed.request, dependencies.products);
  if ('skuTaken' in outcome) return { status: 409, body: { error: `A product ${parsed.request.sku} already exists.` } };
  return { status: 201, body: productView(outcome.product) };
}

async function reprice(request: JsonRequest, dependencies: CatalogDependencies, sku: string): Promise<JsonResponse> {
  const parsed = parsePriceChange(request.body);
  if ('error' in parsed) return { status: 400, body: { error: parsed.error } };

  const product = await changePrice(sku, parsed.price, dependencies);
  return product === undefined ? unknownProduct(sku) : { status: 200, body: productView(product) };
}

async function publish(dependencies: CatalogDependencies, sku: string): Promise<JsonResponse> {
  const product = await putOnSale(sku, dependencies.products);
  return product === undefined ? unknownProduct(sku) : { status: 200, body: productView(product) };
}

async function retire(dependencies: CatalogDependencies, sku: string): Promise<JsonResponse> {
  const product = await withdraw(sku, dependencies);
  return product === undefined ? unknownProduct(sku) : { status: 200, body: productView(product) };
}

// Anybody reads the reviews of a product on sale: the ratings count them all, the latest are shown.
async function showReviews(dependencies: CatalogDependencies, sku: string): Promise<JsonResponse> {
  if (!isReviewable(await dependencies.products.find(sku))) return { status: 404, body: { error: `No product ${sku} on sale.` } };
  const [ratings, latest] = await Promise.all([dependencies.reviews.ratingsOf(sku), dependencies.reviews.latestOf(sku, LATEST_REVIEWS)]);
  return { status: 200, body: { ratings, reviews: latest.map(reviewView) } };
}

// Only a customer reviews; catalog names them by the name customers gives for the token they sent.
async function recordReview(request: JsonRequest, dependencies: CatalogDependencies, sku: string): Promise<JsonResponse> {
  const claims = claimsOf(request.authorization, dependencies.authSecret);
  if (claims === undefined || request.authorization === undefined) return { status: 401, body: { error: 'Signing in is required.' } };
  if (claims.kind !== 'customer') return { status: 403, body: { error: 'Only a customer reviews a product.' } };
  const parsed = parseReview(request.body);
  if ('error' in parsed) return { status: 400, body: { error: parsed.error } };

  try {
    const outcome = await postReview(sku, { customer: claims.sub, authorization: request.authorization, ...parsed }, dependencies);
    if ('unknownProduct' in outcome) return { status: 404, body: { error: `No product ${sku} on sale.` } };
    if ('unknownCustomer' in outcome) return { status: 401, body: { error: 'customers does not know this customer.' } };
    return { status: 201, body: reviewView(outcome.review) };
  } catch (error) {
    if (error instanceof CustomersUnavailableError) return { status: 503, body: { error: error.message } };
    throw error;
  }
}

async function asMerchandiser(
  request: JsonRequest,
  dependencies: CatalogDependencies,
  act: () => Promise<JsonResponse>,
): Promise<JsonResponse> {
  const claims = claimsOf(request.authorization, dependencies.authSecret);
  if (claims === undefined) return { status: 401, body: { error: 'Signing in is required.' } };
  if (claims.kind !== 'merchandiser') return { status: 403, body: { error: 'Only a merchandiser changes the catalogue.' } };
  return act();
}

function unknownProduct(sku: string): JsonResponse {
  return { status: 404, body: { error: `No product ${sku}.` } };
}

function productView(product: Product) {
  const { sku, name, category, price, status, images, description } = product;
  return {
    sku,
    name,
    category,
    price,
    status,
    // The main photo apart, as the storefront's cards show only that one.
    ...(images === undefined || images.length === 0 ? {} : { image: images[0], images }),
    ...(description === undefined ? {} : { description }),
  };
}
