import type { ManagedProduct, ProductStatus } from './catalog-api';

export const BOARD_COLUMNS: readonly { readonly status: ProductStatus; readonly label: string }[] = [
  { status: 'DRAFT', label: 'Draft' },
  { status: 'ON_SALE', label: 'On sale' },
  { status: 'WITHDRAWN', label: 'Withdrawn' },
];

export function statusLabel(status: ProductStatus): string {
  return BOARD_COLUMNS.find((column) => column.status === status)?.label ?? status;
}

/** What catalog is asked to move a product to a column: it publishes and withdraws, it never drafts again. */
export function moveTowards(from: ProductStatus, to: ProductStatus): 'publish' | 'withdraw' | 'none' | 'refused' {
  if (from === to) return 'none';
  if (to === 'ON_SALE') return 'publish';
  if (to === 'WITHDRAWN') return 'withdraw';
  return 'refused';
}

/** The board keeps one card per product: catalog's answer replaces the card it is about, or adds it. */
export function withProduct(products: readonly ManagedProduct[], product: ManagedProduct): ManagedProduct[] {
  const known = products.some((candidate) => candidate.sku === product.sku);
  return known ? products.map((candidate) => (candidate.sku === product.sku ? product : candidate)) : [...products, product];
}

/** A price typed in euros, in cents; null when it is not one. */
export function centsFromEuros(typed: string): number | null {
  const match = /^\s*(\d+)(?:[.,](\d{1,2}))?\s*$/.exec(typed);
  if (match === null) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '0').padEnd(2, '0'));
}

/** A price in cents, as the price field shows it to be edited. */
export function eurosFromCents(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}
