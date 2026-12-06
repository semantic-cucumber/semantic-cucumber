export interface ReservationRequest {
  readonly orderId: string;
  readonly customer: string;
  readonly sku: string;
  readonly quantity: number;
}

export type InventoryEvent =
  | {
      readonly type: 'OrderConfirmed';
      readonly payload: { orderId: string; customer: string; sku: string; quantity: number };
    }
  | {
      readonly type: 'StockShortage';
      readonly payload: { orderId: string; customer: string; sku: string; requested: number; available: number };
    }
  | {
      readonly type: 'StockReplenished';
      readonly payload: { sku: string; available: number };
    };

export type ReservationOutcome = 'RESERVED' | 'SHORTAGE';

export interface StockStore {
  /** Atomically takes `quantity` units if enough are available; false otherwise. */
  tryTake(sku: string, quantity: number): Promise<boolean>;
  available(sku: string): Promise<number>;
  /** Gives back units an order no longer needs. */
  putBack(sku: string, quantity: number): Promise<void>;
}

export interface InventoryEventPublisher {
  publish(event: InventoryEvent): Promise<void>;
}

export interface ReserveStockDependencies {
  readonly stock: StockStore;
  readonly events: InventoryEventPublisher;
}

export type ParsedReservationRequest = { readonly request: ReservationRequest } | { readonly error: string };

export function parseReservationRequest(body: unknown): ParsedReservationRequest {
  if (typeof body !== 'object' || body === null) return { error: 'The reservation must be a JSON object.' };
  const { orderId, customer, sku, quantity } = body as Record<string, unknown>;

  if (typeof orderId !== 'string' || orderId === '') return { error: 'orderId is required.' };
  if (typeof customer !== 'string') return { error: 'customer is required.' };
  if (typeof sku !== 'string' || sku === '') return { error: 'sku is required.' };
  if (!Number.isInteger(quantity) || (quantity as number) <= 0) {
    return { error: 'quantity must be a positive integer.' };
  }

  return { request: { orderId, customer, sku, quantity: quantity as number } };
}

export async function reserveStock(
  request: ReservationRequest,
  dependencies: ReserveStockDependencies,
): Promise<ReservationOutcome> {
  const taken = await dependencies.stock.tryTake(request.sku, request.quantity);
  const event = taken ? orderConfirmed(request) : stockShortage(request, await dependencies.stock.available(request.sku));
  await dependencies.events.publish(event);
  return taken ? 'RESERVED' : 'SHORTAGE';
}

function orderConfirmed({ orderId, customer, sku, quantity }: ReservationRequest): InventoryEvent {
  return { type: 'OrderConfirmed', payload: { orderId, customer, sku, quantity } };
}

function stockShortage({ orderId, customer, sku, quantity }: ReservationRequest, available: number): InventoryEvent {
  return { type: 'StockShortage', payload: { orderId, customer, sku, requested: quantity, available } };
}
