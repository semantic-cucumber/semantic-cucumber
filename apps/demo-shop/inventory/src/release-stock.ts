import type { StockStore } from './reserve-stock.ts';

export interface ReleaseRequest {
  readonly orderId: string;
  readonly sku: string;
  readonly quantity: number;
}

export type ParsedReleaseRequest = { readonly request: ReleaseRequest } | { readonly error: string };

export function parseReleaseRequest(body: unknown): ParsedReleaseRequest {
  if (typeof body !== 'object' || body === null) return { error: 'The release must be a JSON object.' };
  const { orderId, sku, quantity } = body as Record<string, unknown>;

  if (typeof orderId !== 'string' || orderId === '') return { error: 'orderId is required.' };
  if (typeof sku !== 'string' || sku === '') return { error: 'sku is required.' };
  if (!Number.isInteger(quantity) || (quantity as number) <= 0) {
    return { error: 'quantity must be a positive integer.' };
  }

  return { request: { orderId, sku, quantity: quantity as number } };
}

// The units of a cancelled order go back on the shelf: kept reserved, they could never be sold again.
export function releaseStock(request: ReleaseRequest, stock: StockStore): Promise<void> {
  return stock.putBack(request.sku, request.quantity);
}
