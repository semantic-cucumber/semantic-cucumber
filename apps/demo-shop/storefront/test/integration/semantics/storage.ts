import { storageKey, indexedStore, Systems } from '@semantic-cucumber/system';

/** A line as the storefront keeps it, its price in cents and the photo the product had when it was put in. */
export interface CartLine {
  readonly sku: string;
  readonly name: string;
  readonly price: number;
  readonly quantity: number;
  readonly image?: string;
}

/** What a returning customer brings with them: a cart and what they set aside, never a session. */
export const shopStorage = Systems.BrowserStorage.create({
  name: 'storage:shop',
  area: 'localStorage',
  keys: {
    cart: storageKey<CartLine[]>('cart'),
    savedForLater: storageKey<CartLine[]>('saved-for-later'),
  },
});

/** What the browser remembers of a visitor's choices from one visit to the next: no session, only preferences. */
export const shopCookies = Systems.BrowserStorage.create({
  name: 'storage:shop-cookies',
  area: 'cookies',
  keys: { deliveryOffer: storageKey<string>('delivery-offer', { format: 'text' }) },
});

/** A product as the home page recalls it, during the visit. */
export interface ViewedProduct {
  readonly sku: string;
  readonly name: string;
  readonly image?: string;
}

/** What the tab keeps for the length of a visit: a new tab is a new visit. */
export const tabStorage = Systems.BrowserStorage.create({
  name: 'storage:tab',
  area: 'sessionStorage',
  keys: { recentlyViewed: storageKey<ViewedProduct[]>('recently-viewed') },
});

/** A review started and not posted, kept for its product. */
export interface ReviewDraft {
  readonly sku: string;
  readonly comment: string;
}

/** The shop's database in the browser, the one the storefront opens itself. */
export const shopDatabase = Systems.BrowserDatabase.create({
  name: 'storage:shop-db',
  databaseName: 'demo-shop',
  version: 1,
  stores: { reviewDrafts: indexedStore<ReviewDraft>('review-drafts', { keyPath: 'sku' }) },
});
