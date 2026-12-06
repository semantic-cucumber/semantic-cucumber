import type { JsonRequest, JsonResponse } from '../../shared/src/json-http-server.ts';
import { claimsOf, type Claims } from '../../shared/src/tokens.ts';
import type { OrderEvent, OrderEventPublisher } from './order-events.ts';
import {
  holdsReservedStock,
  statusAfterCancellation,
  statusAfterRefund,
  type IdempotentOrders,
  type OrderHiding,
  type OrderHistory,
  type OrderLookup,
} from './order-transitions.ts';
import {
  CatalogUnavailableError,
  InventoryUnavailableError,
  parseOrderRequest,
  placeOrder,
  type InventoryGateway,
  type Order,
  type OrderStatus,
  type OrderStore,
  type PlaceOrderDependencies,
  ProductNotSoldError,
} from './place-order.ts';

/** The payment provider: it pays back what the customer paid for an order. */
export interface PaymentGateway {
  refund(orderId: string): Promise<void>;
}

/** Inventory, giving back the stock it reserved for an order. */
export interface StockRelease {
  release(order: Order): Promise<void>;
}

export interface OrdersDependencies extends PlaceOrderDependencies {
  readonly store: OrderStore & OrderLookup & OrderHiding & OrderHistory & IdempotentOrders;
  readonly inventory: InventoryGateway & StockRelease;
  readonly payments: PaymentGateway;
  readonly events: OrderEventPublisher;
  readonly authSecret: string;
}

// Kept for the clients written before /orders: it must behave exactly as the current route.
const LEGACY_ORDERS_PATH = '/api/orders';

const ORDER_TRANSITION_PATH = /^\/orders\/([^/]+)\/(cancel|refund)$/;
const ORDER_HIDING_PATH = /^\/orders\/([^/]+)\/hide$/;
const ORDER_PATH = /^\/orders\/([^/]+)$/;

interface Transition {
  readonly mayAct: (claims: Claims, order: Order) => boolean;
  readonly nextStatus: (order: Order) => OrderStatus | undefined;
  /** What the transition asks of a partner before the status changes. */
  readonly settle?: (order: Order, dependencies: OrdersDependencies) => Promise<void>;
  /** What the other services learn once the status changed. */
  readonly announce?: (order: Order) => OrderEvent;
}

// A customer cancels their own orders; support cancels any, and alone refunds.
const TRANSITIONS: Readonly<Record<'cancel' | 'refund', Transition>> = {
  cancel: {
    mayAct: (claims, order) => claims.kind === 'support' || (claims.kind === 'customer' && claims.sub === order.customer),
    nextStatus: statusAfterCancellation,
    settle: async (order, dependencies) => {
      if (holdsReservedStock(order)) await dependencies.inventory.release(order);
    },
    // Shipping stops a parcel not handed over yet.
    announce: (order) => ({ type: 'OrderCancelled', payload: { orderId: order.id, customer: order.customer } }),
  },
  refund: {
    mayAct: (claims) => claims.kind === 'support',
    nextStatus: statusAfterRefund,
    settle: (order, dependencies) => dependencies.payments.refund(order.id),
  },
};

export async function routeRequest(request: JsonRequest, dependencies: OrdersDependencies): Promise<JsonResponse> {
  if (request.method === 'GET' && request.path === '/health') return { status: 200, body: { status: 'UP' } };
  if (request.method === 'POST' && (request.path === '/orders' || request.path === LEGACY_ORDERS_PATH)) {
    return createOrder(request, dependencies);
  }
  if (request.method === 'GET' && request.path === '/orders') return listOrders(request, dependencies);
  const transition = request.method === 'POST' ? ORDER_TRANSITION_PATH.exec(request.path) : null;
  if (transition) return changeOrder(request, dependencies, transition[1], TRANSITIONS[transition[2] as 'cancel' | 'refund']);
  const hiding = request.method === 'POST' ? ORDER_HIDING_PATH.exec(request.path) : null;
  if (hiding) return hideOrder(request, dependencies, hiding[1]);
  const reading = request.method === 'GET' ? ORDER_PATH.exec(request.path) : null;
  if (reading) return showOrder(request, dependencies, reading[1]);
  return { status: 404, body: { error: `No route for ${request.method} ${request.path}.` } };
}

async function createOrder(request: JsonRequest, dependencies: OrdersDependencies): Promise<JsonResponse> {
  const claims = claimsOf(request.authorization, dependencies.authSecret);
  if (claims === undefined) return { status: 401, body: { error: 'A signed-in customer is required.' } };
  if (claims.kind !== 'customer') return { status: 403, body: { error: 'Only a customer places an order.' } };

  const parsed = parseOrderRequest(request.body, claims.sub);
  if ('error' in parsed) return { status: 400, body: { error: parsed.error } };

  // A client that lost the answer sends the order again: it gets the first one back, nothing is placed twice.
  if (request.idempotencyKey !== undefined) {
    const placed = await dependencies.store.findByIdempotencyKey(claims.sub, request.idempotencyKey);
    if (placed !== undefined) return orderAnswer(200, placed);
  }

  try {
    const keyed = request.idempotencyKey === undefined ? parsed.request : { ...parsed.request, idempotencyKey: request.idempotencyKey };
    return orderAnswer(201, await placeOrder(keyed, dependencies));
  } catch (error) {
    if (error instanceof ProductNotSoldError) return { status: 422, body: { error: error.message } };
    if (error instanceof CatalogUnavailableError) return { status: 503, body: { error: error.message } };
    if (!(error instanceof InventoryUnavailableError)) throw error;
    return { status: 503, body: { id: error.orderId, status: 'PLACED', error: error.message } };
  }
}

function orderAnswer(status: number, order: Order): JsonResponse {
  return { status, headers: { Location: `/orders/${order.id}` }, body: { id: order.id, status: order.status } };
}

async function changeOrder(
  request: JsonRequest,
  dependencies: OrdersDependencies,
  orderId: string,
  transition: Transition,
): Promise<JsonResponse> {
  const claims = claimsOf(request.authorization, dependencies.authSecret);
  if (claims === undefined) return { status: 401, body: { error: 'Signing in is required.' } };

  const order = await dependencies.store.find(orderId);
  if (order === undefined) return { status: 404, body: { error: `No order ${orderId}.` } };
  if (!transition.mayAct(claims, order)) return { status: 403, body: { error: 'Not allowed on this order.' } };

  const status = transition.nextStatus(order);
  if (status === undefined) return { status: 409, body: { error: `The order is ${order.status}.` } };

  // The partner settles first: an order marked refunded that the provider refused would never be paid back, a
  // cancelled one whose stock inventory kept could never be sold again.
  try {
    await transition.settle?.(order, dependencies);
  } catch (error) {
    return { status: 502, body: { id: order.id, status: order.status, error: (error as Error).message } };
  }

  await dependencies.store.updateStatus(order.id, status);
  if (transition.announce !== undefined) await dependencies.events.publish(transition.announce(order));
  return { status: 200, body: { id: order.id, status } };
}

// The history is the signed-in customer's own: nobody reads another customer's list, support included.
async function listOrders(request: JsonRequest, dependencies: OrdersDependencies): Promise<JsonResponse> {
  const claims = claimsOf(request.authorization, dependencies.authSecret);
  if (claims === undefined) return { status: 401, body: { error: 'Signing in is required.' } };
  if (claims.kind !== 'customer') return { status: 403, body: { error: 'Only a customer has an order history.' } };
  return { status: 200, body: await dependencies.store.shownOrdersOf(claims.sub) };
}

// The same 204 for an order of someone else as for an unknown one: the answer must not tell a
// customer which order ids exist.
async function hideOrder(request: JsonRequest, dependencies: OrdersDependencies, orderId: string): Promise<JsonResponse> {
  const claims = claimsOf(request.authorization, dependencies.authSecret);
  if (claims === undefined) return { status: 401, body: { error: 'Signing in is required.' } };
  if (claims.kind !== 'customer') return { status: 403, body: { error: 'Only a customer hides an order from their history.' } };

  const order = await dependencies.store.find(orderId);
  if (order?.customer === claims.sub) await dependencies.store.hide(order.id);
  return { status: 204, body: undefined };
}

// Someone else's order answers like an unknown one: a customer must not learn which order ids exist.
async function showOrder(request: JsonRequest, dependencies: OrdersDependencies, orderId: string): Promise<JsonResponse> {
  const claims = claimsOf(request.authorization, dependencies.authSecret);
  if (claims === undefined) return { status: 401, body: { error: 'Signing in is required.' } };

  const order = await dependencies.store.find(orderId);
  const visible = order !== undefined && (claims.kind === 'support' || (claims.kind === 'customer' && claims.sub === order.customer));
  if (!visible) return { status: 404, body: { error: `No order ${orderId}.` } };
  return { status: 200, body: order };
}
