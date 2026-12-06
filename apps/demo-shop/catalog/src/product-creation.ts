import type { Product, ProductStore } from './product.ts';

export interface ProductRequest {
  readonly sku: string;
  readonly name: string;
  readonly category: string;
  readonly price: number;
  readonly images?: readonly string[];
  readonly description?: string;
}

export type ParsedProduct = { readonly request: ProductRequest } | { readonly error: string };

// The SKU is what orders and inventory exchange: lower-case words joined by dashes, as `mug-blue`.
const SKU = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function parseProduct(body: unknown): ParsedProduct {
  if (typeof body !== 'object' || body === null) return { error: 'The product must be a JSON object.' };
  const { sku, name, category, price, images, description } = body as Record<string, unknown>;

  if (typeof sku !== 'string' || !SKU.test(sku)) return { error: 'sku must be lower-case words joined by dashes.' };
  if (typeof name !== 'string' || name.trim() === '') return { error: 'name is required.' };
  if (typeof category !== 'string' || category.trim() === '') return { error: 'category is required.' };
  const parsedPrice = parsePriceValue(price);
  if ('error' in parsedPrice) return parsedPrice;

  if (images !== undefined && !(Array.isArray(images) && images.every((image) => typeof image === 'string' && image !== ''))) {
    return { error: 'images must be a list of addresses.' };
  }
  if (description !== undefined && typeof description !== 'string') return { error: 'description must be a text.' };

  return {
    request: {
      sku,
      name: name.trim(),
      category: category.trim(),
      price: parsedPrice.price,
      ...(images === undefined ? {} : { images: images as string[] }),
      ...(description === undefined || description.trim() === '' ? {} : { description: description.trim() }),
    },
  };
}

/** A price in cents: a positive integer. */
export function parsePriceValue(price: unknown): { readonly price: number } | { readonly error: string } {
  if (!Number.isInteger(price) || (price as number) <= 0) return { error: 'price must be a positive number of cents.' };
  return { price: price as number };
}

// A new product starts as a draft: it reaches the catalogue only once a merchandiser puts it on sale.
export async function createProduct(request: ProductRequest, products: ProductStore): Promise<{ readonly product: Product } | { readonly skuTaken: true }> {
  if ((await products.find(request.sku)) !== undefined) return { skuTaken: true };

  const product: Product = { ...request, status: 'DRAFT' };
  await products.insert(product);
  return { product };
}
