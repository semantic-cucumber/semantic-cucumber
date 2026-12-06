import assert from 'node:assert/strict';

import { Then, When } from '@cucumber/cucumber';

import { findOrders } from '../support/database';
import { postOrder } from '../support/shop-api';
import type { ShopWorld } from '../support/world';

When(/^I send POST \/orders with "([^"]*)" and (\d+)$/, async function (this: ShopWorld, sku: string, quantity: string) {
  this.response = await postOrder(this.token, sku, Number(quantity));
});

Then(/^the response status is (\d+)$/, function (this: ShopWorld, status: string) {
  assert.equal(this.response?.status, Number(status));
});

Then(/^the orders table contains (\d+) "([^"]*)" with status "([^"]*)"$/, async function (quantity: string, sku: string, status: string) {
  assert.deepEqual(await findOrders(), [{ sku, quantity: Number(quantity), status }]);
});

Then(/^the orders table is empty$/, async function () {
  assert.deepEqual(await findOrders(), []);
});
