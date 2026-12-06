import type { Product } from './catalog-api';
import { formatPrice } from './money';
import type { Order } from './orders-api';
import { productPhoto } from './visual';

/** What an order page shows of what was bought: orders keeps only the SKU, catalog gives the rest. */
export interface OrderedItem {
  readonly name: string;
  /** The product page, or null when catalog no longer sells the product: there is no page to open. */
  readonly page: string | null;
  readonly category: string | null;
  readonly photo: string | null;
  /** "3 × €12.00 — €36.00". */
  readonly amount: string;
}

export function orderedItem(order: Order, product: Product | null): OrderedItem {
  return {
    name: product?.name ?? order.sku,
    page: product === null ? null : `/products/${encodeURIComponent(product.sku)}`,
    category: product?.category ?? null,
    photo: product === null ? null : productPhoto(product.image),
    amount: `${order.quantity} × ${formatPrice(order.unitPrice)} — ${formatPrice(order.unitPrice * order.quantity)}`,
  };
}
