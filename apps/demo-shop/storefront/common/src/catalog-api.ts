import { callApi, type ApiResult } from './api';

const CATALOG = '/api/catalog';

/** A product as catalog serves it; the price is in cents. */
export interface Product {
  readonly sku: string;
  readonly name: string;
  readonly category: string;
  readonly price: number;
  /** The main photo, when the product has any. */
  readonly image?: string;
  /** Every photo of the product, the main one first. */
  readonly images?: readonly string[];
  /** A few words on the product, for its page. */
  readonly description?: string;
}

/** The categories the storefront offers: catalog has no route that lists them. */
export const CATEGORIES: readonly { readonly slug: string; readonly label: string }[] = [
  { slug: 'lamps', label: 'Lamps' },
  { slug: 'chairs', label: 'Chairs' },
  { slug: 'notebooks', label: 'Notebooks' },
];

/** The category a link asks for (`?category=chairs`), or the first one when it names none the storefront offers. */
export function offeredCategory(asked: string | null): string {
  return CATEGORIES.find((category) => category.slug === asked)?.slug ?? CATEGORIES[0]!.slug;
}

export function productsIn(category: string): Promise<ApiResult<Product[]>> {
  return callApi({ method: 'GET', path: `${CATALOG}/categories/${encodeURIComponent(category)}/products` });
}

export function productBySku(sku: string): Promise<ApiResult<Product>> {
  return callApi({ method: 'GET', path: `${CATALOG}/products/${encodeURIComponent(sku)}` });
}

export type ProductStatus = 'DRAFT' | 'ON_SALE' | 'WITHDRAWN';

/** A product as a merchandiser sees it: with its state. */
export interface ManagedProduct extends Product {
  readonly status: ProductStatus;
}

export function createProduct(token: string | null, product: Product): Promise<ApiResult<ManagedProduct>> {
  return callApi({ method: 'POST', path: `${CATALOG}/products`, body: product, token });
}

export function reprice(token: string | null, sku: string, price: number): Promise<ApiResult<ManagedProduct>> {
  return callApi({ method: 'PUT', path: `${CATALOG}/products/${encodeURIComponent(sku)}/price`, body: { price }, token });
}

export function publish(token: string | null, sku: string): Promise<ApiResult<ManagedProduct>> {
  return callApi({ method: 'POST', path: `${CATALOG}/products/${encodeURIComponent(sku)}/publish`, token });
}

export function withdraw(token: string | null, sku: string): Promise<ApiResult<ManagedProduct>> {
  return callApi({ method: 'POST', path: `${CATALOG}/products/${encodeURIComponent(sku)}/withdraw`, token });
}

/** What the product page suggests beside a product: others on sale in its category, a handful of them. */
export function relatedProducts(inCategory: readonly Product[], shown: Product, count = 4): Product[] {
  return inCategory.filter((product) => product.sku !== shown.sku).slice(0, count);
}
