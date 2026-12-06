import type { InventoryEventPublisher } from './reserve-stock.ts';
import type { StockLevel } from './stock-levels.ts';

/** Units arrived, a day announced for the next delivery, or both. */
export interface RestockRequest {
  readonly sku: string;
  readonly quantity?: number;
  readonly expectedBack?: string;
}

export interface Restocking {
  /** Adds the units and forgets the day announced; the units there were before, or undefined for an unknown product. */
  receive(sku: string, quantity: number): Promise<number | undefined>;
  /** Announces the day the next delivery comes; false for an unknown product. */
  expectBack(sku: string, day: string): Promise<boolean>;
  level(sku: string): Promise<StockLevel | undefined>;
}

export interface RestockDependencies {
  readonly stock: Restocking;
  readonly events: InventoryEventPublisher;
}

export type ParsedRestockRequest = { readonly request: RestockRequest } | { readonly error: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseRestockRequest(body: unknown): ParsedRestockRequest {
  if (typeof body !== 'object' || body === null) return { error: 'The restock must be a JSON object.' };
  const { sku, quantity, expectedBack } = body as Record<string, unknown>;

  if (typeof sku !== 'string' || sku === '') return { error: 'sku is required.' };
  if (quantity === undefined && expectedBack === undefined) return { error: 'A restock brings units, announces a day, or both.' };
  if (quantity !== undefined && (!Number.isInteger(quantity) || (quantity as number) <= 0)) return { error: 'quantity must be a positive integer.' };
  if (expectedBack !== undefined && !isDay(expectedBack)) return { error: 'expectedBack must be a day, YYYY-MM-DD.' };

  return {
    request: {
      sku,
      ...(quantity === undefined ? {} : { quantity: quantity as number }),
      ...(expectedBack === undefined ? {} : { expectedBack: expectedBack as string }),
    },
  };
}

function isDay(value: unknown): boolean {
  if (typeof value !== 'string' || !DAY.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value);
}

// The customers waiting for the product hear of it once only: when units come back to a product that had none.
export async function restock(request: RestockRequest, dependencies: RestockDependencies): Promise<StockLevel | undefined> {
  if (request.quantity !== undefined) {
    const before = await dependencies.stock.receive(request.sku, request.quantity);
    if (before === undefined) return undefined;
    if (before === 0) {
      await dependencies.events.publish({ type: 'StockReplenished', payload: { sku: request.sku, available: request.quantity } });
    }
  }
  if (request.expectedBack !== undefined && !(await dependencies.stock.expectBack(request.sku, request.expectedBack))) return undefined;
  return dependencies.stock.level(request.sku);
}
