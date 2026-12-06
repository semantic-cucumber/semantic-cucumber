import type { Product } from './catalog-api';

/** A line of the cart: what was put in, at the price shown then. */
export interface CartLine {
  readonly sku: string;
  readonly name: string;
  readonly price: number;
  readonly quantity: number;
  readonly image?: string;
}

/** The cart lives in the browser, under this key: a returning customer finds it. */
export const CART_KEY = 'cart';

/** What the customer set aside lives beside it, under its own key, and never counts in the total. */
export const SAVED_FOR_LATER_KEY = 'saved-for-later';

/** What the cart keeps of a product: enough to show the line again without asking catalog. */
export function cartItemOf(product: Product): Omit<CartLine, 'quantity'> {
  const item = { sku: product.sku, name: product.name, price: product.price };
  return product.image === undefined ? item : { ...item, image: product.image };
}

export function addToCart(lines: readonly CartLine[], product: Omit<CartLine, 'quantity'>): CartLine[] {
  const existing = lines.find((line) => line.sku === product.sku);
  if (existing === undefined) return [...lines, { ...product, quantity: 1 }];
  return lines.map((line) => (line.sku === product.sku ? { ...line, quantity: line.quantity + 1 } : line));
}

/** A quantity under one removes the line: a cart never holds zero of something. */
export function changeQuantity(lines: readonly CartLine[], sku: string, quantity: number): CartLine[] {
  if (quantity < 1) return removeFromCart(lines, sku);
  return lines.map((line) => (line.sku === sku ? { ...line, quantity } : line));
}

export function removeFromCart(lines: readonly CartLine[], sku: string): CartLine[] {
  return lines.filter((line) => line.sku !== sku);
}

/**
 * Moves a line from one list to the other, with its quantity; a product already in the other list gets the two
 * quantities, since each list holds a product once. Unknown in the first list, nothing moves.
 */
export function moveLine(from: readonly CartLine[], to: readonly CartLine[], sku: string): { from: CartLine[]; to: CartLine[] } {
  const moved = from.find((line) => line.sku === sku);
  if (moved === undefined) return { from: [...from], to: [...to] };
  const already = to.find((line) => line.sku === sku);
  return {
    from: removeFromCart(from, sku),
    to: already === undefined ? [...to, moved] : to.map((line) => (line.sku === sku ? { ...line, quantity: line.quantity + moved.quantity } : line)),
  };
}

export function lineTotal(line: CartLine): number {
  return line.price * line.quantity;
}

export function cartTotal(lines: readonly CartLine[]): number {
  return lines.reduce((total, line) => total + lineTotal(line), 0);
}

/** What was stored, or an empty cart when it is missing or no longer readable. */
export function readCart(stored: string | null): CartLine[] {
  if (stored === null) return [];
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed.filter(isCartLine) : [];
  } catch {
    return [];
  }
}

export function writeCart(lines: readonly CartLine[]): string {
  return JSON.stringify(lines);
}

function isCartLine(value: unknown): value is CartLine {
  if (typeof value !== 'object' || value === null) return false;
  const line = value as Record<string, unknown>;
  return (
    typeof line['sku'] === 'string' &&
    typeof line['name'] === 'string' &&
    Number.isInteger(line['price']) &&
    Number.isInteger(line['quantity']) &&
    (line['quantity'] as number) > 0 &&
    (line['image'] === undefined || typeof line['image'] === 'string')
  );
}
