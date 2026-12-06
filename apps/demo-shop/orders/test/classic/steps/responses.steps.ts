import assert from 'node:assert/strict';

import { Then } from '@cucumber/cucumber';

import type { OrdersWorld } from '../support/world.ts';

Then('{actor} receives {int}', function (this: OrdersWorld, _name: string, status: number) {
  const response = this.lastResponse();
  assert.equal(response.status, status, `unexpected status, body: ${JSON.stringify(response.body)}`);
});

Then('{actor} is given the address of the order placed', function (this: OrdersWorld, _name: string) {
  const response = this.lastResponse();
  assert.equal(response.location, `/orders/${(response.body as { id: string }).id}`);
});

Then('{actor} is answered the order {string}', function (this: OrdersWorld, _name: string, orderId: string) {
  const response = this.lastResponse();
  assert.equal((response.body as { id: string }).id, orderId);
  assert.equal(response.location, `/orders/${orderId}`);
});

Then('{actor} is shown the orders {string}', function (this: OrdersWorld, _name: string, orderIds: string) {
  assert.deepEqual(listedOrderIds(this), orderIds.split(',').map((orderId) => orderId.trim()));
});

Then('{actor} is shown no order', function (this: OrdersWorld, _name: string) {
  assert.deepEqual(listedOrderIds(this), []);
});

function listedOrderIds(world: OrdersWorld): string[] {
  const body = world.lastResponse().body;
  assert.ok(Array.isArray(body), `the history should be a list, got ${JSON.stringify(body)}`);
  return (body as { id: string }[]).map(({ id }) => id);
}
