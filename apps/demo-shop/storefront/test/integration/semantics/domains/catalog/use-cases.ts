import { UseCases } from '@semantic-cucumber/cucumber';
import type { Actor } from '@semantic-cucumber/cucumber';

import { ProductPage } from '../../pages/product.page';

export interface Review {
  readonly rating: number;
  readonly comment?: string;
}

export const postReview = UseCases.create({
  description: 'Post a review of a product',
  ui: {
    access: 'authenticated',
    exec: async (customer, { sku, rating, comment }: { sku: string } & Review) => {
      await customer.open(ProductPage, { sku });
      await customer.choose(ProductPage.rating, String(rating));
      if (comment !== undefined) await customer.fill(ProductPage.comment, comment);
      await customer.click(ProductPage.postReview);
    },
  },
});

export interface StockAlert {
  /** A visitor types it, a signed-in customer finds theirs already there. */
  readonly email?: string;
  readonly categoryDeals?: boolean;
}

// Anyone may ask: a visitor leaves an e-mail, a customer is told at theirs.
async function setAlert(shopper: Actor, { email, categoryDeals }: StockAlert): Promise<void> {
  if (email !== undefined) await shopper.fill(ProductPage.alertEmail, email);
  if (categoryDeals === true) await shopper.check(ProductPage.categoryDeals);
  await shopper.click(ProductPage.notifyMe);
}

export const askToBeToldWhenBack = UseCases.create({
  description: 'Ask to be told when a product is back',
  ui: {
    access: 'public',
    exec: async (shopper: Actor, { sku, alert }: { sku: string; alert: StockAlert }) => {
      await shopper.open(ProductPage, { sku });
      await setAlert(shopper, alert);
    },
  },
});

// Only the screen that set an alert knows its id, notifications listing none: the use case sets it first.
export const cancelStockAlert = UseCases.create({
  description: 'Cancel a stock alert',
  ui: {
    access: 'public',
    exec: async (shopper: Actor, { sku, alert }: { sku: string; alert: StockAlert }) => {
      await shopper.open(ProductPage, { sku });
      await setAlert(shopper, alert);
      await shopper.click(ProductPage.cancelAlert);
    },
  },
});
