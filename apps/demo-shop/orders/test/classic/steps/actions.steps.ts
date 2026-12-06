import { When } from '@cucumber/cucumber';

import { requestOrders } from '../support/orders-api.ts';
import type { OrdersWorld } from '../support/world.ts';

When('{actor} orders {int} unit(s) of {string}', async function (this: OrdersWorld, name: string, quantity: number, sku: string) {
  await this.act(undefined, () => requestOrders('POST', '/orders', this.actors.tokenOf(name), { sku, quantity }));
});

When('{actor} orders {int} unit(s) of {string}, gift wrapped', async function (this: OrdersWorld, name: string, quantity: number, sku: string) {
  await this.act(undefined, () => requestOrders('POST', '/orders', this.actors.tokenOf(name), { sku, quantity, giftWrap: true }));
});

When(
  '{actor} orders {int} unit(s) of {string} again, under the idempotency key {string}',
  async function (this: OrdersWorld, name: string, quantity: number, sku: string, key: string) {
    await this.act(undefined, () => requestOrders('POST', '/orders', this.actors.tokenOf(name), { sku, quantity }, key));
  },
);

When('{actor} cancels the order {string}', async function (this: OrdersWorld, name: string, orderId: string) {
  await this.act(orderId, () => requestOrders('POST', `/orders/${orderId}/cancel`, this.actors.tokenOf(name)));
});

When('{actor} refunds the order {string}', async function (this: OrdersWorld, name: string, orderId: string) {
  await this.act(orderId, () => requestOrders('POST', `/orders/${orderId}/refund`, this.actors.tokenOf(name)));
});

When('{actor} hides the order {string}', async function (this: OrdersWorld, name: string, orderId: string) {
  await this.act(orderId, () => requestOrders('POST', `/orders/${orderId}/hide`, this.actors.tokenOf(name)));
});

When('{actor} lists their orders', async function (this: OrdersWorld, name: string) {
  await this.act(undefined, () => requestOrders('GET', '/orders', this.actors.tokenOf(name)));
});
