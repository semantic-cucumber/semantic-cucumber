import type { Order, OrderStatus } from './place-order.ts';

export interface OrderLookup {
  find(orderId: string): Promise<Order | undefined>;
}

/** The order a customer already placed under an idempotency key. */
export interface IdempotentOrders {
  findByIdempotencyKey(customer: string, key: string): Promise<Order | undefined>;
}

/** A customer's history: their orders still shown, the latest placed first. */
export interface OrderHistory {
  shownOrdersOf(customer: string): Promise<Order[]>;
}

/** Taking an order out of its customer's history: it stays recorded, only its visibility changes. */
export interface OrderHiding {
  hide(orderId: string): Promise<void>;
}

const CANCELLABLE: readonly OrderStatus[] = ['PLACED', 'CONFIRMED', 'AWAITING_STOCK'];

/** The status a cancellation leads to, or undefined when the order can no longer be cancelled. */
export function statusAfterCancellation(order: Order): OrderStatus | undefined {
  return CANCELLABLE.includes(order.status) ? 'CANCELLED' : undefined;
}

// Only a confirmed order had its stock reserved: placed, inventory never answered; awaiting stock, it took none.
export function holdsReservedStock(order: Order): boolean {
  return order.status === 'CONFIRMED';
}

// Only a cancelled order is refunded: refunding a live order would pay back goods still on their way.
export function statusAfterRefund(order: Order): OrderStatus | undefined {
  return order.status === 'CANCELLED' ? 'REFUNDED' : undefined;
}
