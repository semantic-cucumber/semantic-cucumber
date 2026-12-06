import { callApi, type ApiResult } from './api';

const ORDERS = '/api/orders';

export type OrderStatus = 'PLACED' | 'CONFIRMED' | 'AWAITING_STOCK' | 'CANCELLED' | 'REFUNDED';

export interface Order {
  readonly id: string;
  readonly sku: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly status: OrderStatus;
}

export interface PlacedOrder {
  readonly id: string;
  readonly status: OrderStatus;
}

/** orders takes one product per order: the customer comes from the token; `giftWrap` is sent only when chosen. */
export function placeOrder(token: string | null, sku: string, quantity: number, giftWrap = false): Promise<ApiResult<PlacedOrder>> {
  return callApi({ method: 'POST', path: `${ORDERS}/orders`, body: giftWrap ? { sku, quantity, giftWrap } : { sku, quantity }, token });
}

/** The signed-in customer's orders, the latest first, those they hid left out. */
export function myOrders(token: string | null): Promise<ApiResult<Order[]>> {
  return callApi({ method: 'GET', path: `${ORDERS}/orders`, token });
}

export function orderById(token: string | null, orderId: string): Promise<ApiResult<Order>> {
  return callApi({ method: 'GET', path: `${ORDERS}/orders/${encodeURIComponent(orderId)}`, token });
}

export function cancelOrder(token: string | null, orderId: string): Promise<ApiResult<PlacedOrder>> {
  return callApi({ method: 'POST', path: `${ORDERS}/orders/${encodeURIComponent(orderId)}/cancel`, token });
}

export function hideOrder(token: string | null, orderId: string): Promise<ApiResult<undefined>> {
  return callApi({ method: 'POST', path: `${ORDERS}/orders/${encodeURIComponent(orderId)}/hide`, token });
}

const CANCELLABLE: readonly OrderStatus[] = ['PLACED', 'CONFIRMED', 'AWAITING_STOCK'];

export function isCancellable(order: Order): boolean {
  return CANCELLABLE.includes(order.status);
}
