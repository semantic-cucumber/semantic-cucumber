import type { ApiResult } from './api';
import type { CartLine } from './cart';
import type { PlacedOrder } from './orders-api';

export type PlaceOne = (sku: string, quantity: number) => Promise<ApiResult<PlacedOrder>>;

export interface CheckoutOutcome {
  readonly placed: readonly { readonly line: CartLine; readonly order: PlacedOrder }[];
  readonly failure?: { readonly line: CartLine; readonly status: number; readonly error: string };
}

/**
 * orders takes one product per order, so a cart becomes one order per line, in turn. The first refusal stops the
 * checkout: what was placed stays placed, the rest stays in the cart for another try.
 */
export async function placeEachLine(lines: readonly CartLine[], place: PlaceOne): Promise<CheckoutOutcome> {
  const placed: { line: CartLine; order: PlacedOrder }[] = [];
  for (const line of lines) {
    const result = await place(line.sku, line.quantity);
    if (!result.ok) return { placed, failure: { line, status: result.status, error: result.error } };
    placed.push({ line, order: result.body });
  }
  return { placed };
}

const PRODUCT_NOT_SOLD = 422;

/** The error toast of a refused checkout: a product no longer sold is named, anything else is to try again. */
export function checkoutFailureMessage(failure: NonNullable<CheckoutOutcome['failure']>): string {
  return failure.status === PRODUCT_NOT_SOLD ? `${failure.line.name} is no longer on sale` : 'The order could not be placed, try again';
}
