import { Given } from '@cucumber/cucumber';

import { toCents } from '../support/money.ts';
import type { OrdersWorld } from '../support/world.ts';

Given('the catalog sells {string} at {float}', async function (this: OrdersWorld, sku: string, price: number) {
  await this.env.partners.catalogSells(sku, toCents(price));
});

Given('the catalog no longer sells {string}', async function (this: OrdersWorld, sku: string) {
  await this.env.partners.catalogDoesNotSell(sku);
});

Given('the catalog is unavailable', async function (this: OrdersWorld) {
  await this.env.partners.catalogIsUnavailable();
});

Given('inventory can reserve the stock', async function (this: OrdersWorld) {
  await this.env.partners.inventoryAnswersReservations('RESERVED');
});

Given('inventory is out of stock', async function (this: OrdersWorld) {
  await this.env.partners.inventoryAnswersReservations('SHORTAGE');
});

Given('inventory is unavailable', async function (this: OrdersWorld) {
  await this.env.partners.inventoryIsUnavailable();
});

Given('inventory can release the stock', async function (this: OrdersWorld) {
  await this.env.partners.inventoryReleasesStock();
});

Given('inventory cannot release the stock', async function (this: OrdersWorld) {
  await this.env.partners.inventoryCannotReleaseStock();
});

Given('the payment provider is unavailable', async function (this: OrdersWorld) {
  await this.env.partners.paymentProviderIsUnavailable();
});
