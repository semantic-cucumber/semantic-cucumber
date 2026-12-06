/** A product as the home page recalls it: enough to show it and lead back to it. */
export interface ViewedProduct {
  readonly sku: string;
  readonly name: string;
  readonly image?: string;
}

type TabStorage = Pick<Storage, 'getItem' | 'setItem'>;

const RECENTLY_VIEWED_KEY = 'recently-viewed';
const KEPT = 4;

/** Kept for the tab only: a new tab starts a new visit. */
export function recentlyViewed(storage: TabStorage): ViewedProduct[] {
  try {
    const kept: unknown = JSON.parse(storage.getItem(RECENTLY_VIEWED_KEY) ?? '[]');
    return Array.isArray(kept) ? (kept as ViewedProduct[]) : [];
  } catch {
    return [];
  }
}

export function rememberViewed(storage: TabStorage, product: ViewedProduct): void {
  const viewed = { sku: product.sku, name: product.name, ...(product.image === undefined ? {} : { image: product.image }) };
  const others = recentlyViewed(storage).filter(({ sku }) => sku !== product.sku);
  storage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify([viewed, ...others].slice(0, KEPT)));
}
