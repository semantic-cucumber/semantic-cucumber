import type { Order } from './place-order.ts';

/** How an order is stored: a word for its packaging, which reads back the same on MySQL and Postgres. */
export type StoredOrder = Omit<Order, 'giftWrap'> & { readonly packaging: Packaging };

type Packaging = 'PLAIN' | 'GIFT_WRAPPED';

export function packagingOf(order: Pick<Order, 'giftWrap'>): Packaging {
  return order.giftWrap ? 'GIFT_WRAPPED' : 'PLAIN';
}

export function toOrder({ packaging, ...order }: StoredOrder): Order {
  return { ...order, giftWrap: packaging === 'GIFT_WRAPPED' };
}
