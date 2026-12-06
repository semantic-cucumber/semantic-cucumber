import type { StockLevel } from './stock-levels.ts';

/** A row of the stock table, as both engines read it back. */
export interface StockRow {
  readonly sku: string;
  readonly available: number | string;
  readonly expected_back: string | null;
}

export function levelOf(row: StockRow): StockLevel {
  return { sku: row.sku, available: Number(row.available), ...(row.expected_back === null ? {} : { expectedBack: row.expected_back }) };
}
