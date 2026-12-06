export interface OrderRequest {
  readonly customer: string;
  readonly sku: string;
  readonly quantity: number;
  readonly giftWrap: boolean;
  /** Sent by the client to get this order back if it sends it again. */
  readonly idempotencyKey?: string;
}

export type OrderStatus = 'PLACED' | 'CONFIRMED' | 'AWAITING_STOCK' | 'CANCELLED' | 'REFUNDED';

export interface Order extends OrderRequest {
  readonly id: string;
  readonly status: OrderStatus;
  /** In cents, as the catalogue sold it when the order was placed. */
  readonly unitPrice: number;
}

export type ReservationOutcome = 'RESERVED' | 'SHORTAGE';

export interface OrderStore {
  insert(order: Order): Promise<void>;
  updateStatus(orderId: string, status: OrderStatus): Promise<void>;
}

export interface InventoryGateway {
  reserve(order: Order): Promise<ReservationOutcome>;
}

export interface CatalogGateway {
  /** The price in cents of a product on sale, or undefined when the catalogue does not sell it. */
  priceOf(sku: string): Promise<number | undefined>;
}

export interface PlaceOrderDependencies {
  readonly store: OrderStore;
  readonly catalog: CatalogGateway;
  readonly inventory: InventoryGateway;
  readonly newOrderId: () => string;
}

export type ParsedOrderRequest = { readonly request: OrderRequest } | { readonly error: string };

// The customer is whoever the token authenticates, never a field of the body: a
// signed-in customer cannot place an order in someone else's name.
export function parseOrderRequest(body: unknown, customer: string): ParsedOrderRequest {
  if (typeof body !== 'object' || body === null) return { error: 'The order must be a JSON object.' };
  const { sku, quantity, giftWrap = false } = body as Record<string, unknown>;

  if (typeof sku !== 'string' || sku === '') return { error: 'sku is required.' };
  if (!Number.isInteger(quantity) || (quantity as number) <= 0) {
    return { error: 'quantity must be a positive integer.' };
  }
  if (typeof giftWrap !== 'boolean') return { error: 'giftWrap must be true or false.' };

  return { request: { customer, sku, quantity: quantity as number, giftWrap } };
}

export class ProductNotSoldError extends Error {
  constructor(sku: string) {
    super(`the catalogue does not sell ${sku}`);
  }
}

export class CatalogUnavailableError extends Error {
  constructor(sku: string, cause: unknown) {
    super(`the catalogue could not give the price of ${sku}`, { cause });
  }
}

export class InventoryUnavailableError extends Error {
  readonly orderId: string;

  constructor(orderId: string, cause: unknown) {
    super(`inventory could not reserve the stock of order ${orderId}`, { cause });
    this.orderId = orderId;
  }
}

// The price is read before anything is written: an order the catalogue cannot price is not an order. The order is
// then persisted before inventory is called: a reservation must always refer to an order that exists, even if the
// call fails halfway. On that failure the order stays PLACED, so it can be retried rather than lost.
export async function placeOrder(request: OrderRequest, dependencies: PlaceOrderDependencies): Promise<Order> {
  const unitPrice = await priceOrFail(request.sku, dependencies.catalog);
  const placed: Order = { ...request, id: dependencies.newOrderId(), status: 'PLACED', unitPrice };
  await dependencies.store.insert(placed);

  const outcome = await reserveOrFail(placed, dependencies.inventory);
  const status = statusAfter(outcome);
  await dependencies.store.updateStatus(placed.id, status);

  return { ...placed, status };
}

async function priceOrFail(sku: string, catalog: CatalogGateway): Promise<number> {
  let price: number | undefined;
  try {
    price = await catalog.priceOf(sku);
  } catch (error) {
    throw new CatalogUnavailableError(sku, error);
  }
  if (price === undefined) throw new ProductNotSoldError(sku);
  return price;
}

async function reserveOrFail(order: Order, inventory: InventoryGateway): Promise<ReservationOutcome> {
  try {
    return await inventory.reserve(order);
  } catch (error) {
    throw new InventoryUnavailableError(order.id, error);
  }
}

function statusAfter(outcome: ReservationOutcome): OrderStatus {
  return outcome === 'RESERVED' ? 'CONFIRMED' : 'AWAITING_STOCK';
}
