import { callApi, type ApiResult } from './api';

const INVENTORY = '/api/inventory';

/** What inventory has of a product; `expectedBack` is a date (YYYY-MM-DD) when a delivery is planned. */
export interface StockLevel {
  readonly sku: string;
  readonly available: number;
  readonly expectedBack?: string;
}

export interface Availability {
  readonly inStock: boolean;
  readonly expectedBack: string | null;
}

/** Anybody reads the stock: the products inventory holds among those asked. */
export function stockOf(skus: readonly string[]): Promise<ApiResult<StockLevel[]>> {
  return callApi({ method: 'GET', path: `${INVENTORY}/stock?skus=${skus.map(encodeURIComponent).join(',')}` });
}

/**
 * A product inventory says nothing about, or when inventory did not answer, is taken as in stock: a failed reading
 * must not stop a sale, orders answers AWAITING_STOCK when there really is none.
 */
export function availabilityOf(levels: readonly StockLevel[] | null, sku: string): Availability {
  const level = levels?.find((candidate) => candidate.sku === sku);
  if (level === undefined || level.available > 0) return { inStock: true, expectedBack: null };
  return { inStock: false, expectedBack: level.expectedBack ?? null };
}

const DAY_AND_MONTH = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** What the product page says of a product out of stock. */
export function outOfStockNotice(availability: Availability): string {
  if (availability.expectedBack === null) return 'Out of stock';
  const date = new Date(`${availability.expectedBack}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? 'Out of stock' : `Out of stock · expected back on ${DAY_AND_MONTH.format(date)}`;
}
