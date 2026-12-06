/** What inventory has of a product; `expectedBack` is the day a delivery is announced for, when one is. */
export interface StockLevel {
  readonly sku: string;
  readonly available: number;
  readonly expectedBack?: string;
}

export interface StockLevels {
  /** The products inventory knows among these; the others are left out. */
  levelsOf(skus: readonly string[]): Promise<StockLevel[]>;
}

/** `?skus=a,b`: the products asked, without the empty names a trailing comma leaves. */
export function skusAsked(query: Readonly<Record<string, string>> | undefined): string[] | undefined {
  const asked = query?.['skus'];
  if (asked === undefined) return undefined;
  return asked.split(',').filter((sku) => sku !== '');
}
