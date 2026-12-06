import assert from 'node:assert/strict';

import { Then, type DataTable } from '@cucumber/cucumber';

import { customerIdOf } from '../support/actors.ts';
import type { OrderRow } from '../support/database/order-database.ts';
import { toCents } from '../support/money.ts';
import type { OrdersWorld } from '../support/world.ts';

Then(
  'an order of {int} {string} is recorded for {actor} as {string}',
  async function (this: OrdersWorld, quantity: number, sku: string, name: string, status: string) {
    const order = await theOnlyRecordedOrder(this);
    assert.deepEqual(
      { customer: order.customer, sku: order.sku, quantity: order.quantity, status: order.status },
      { customer: customerIdOf(name), sku, quantity, status },
    );
  },
);

// Every row is a recorded order and nothing else is recorded; the order the service answered with is among them.
Then('the following order is recorded:', async function (this: OrdersWorld, table: DataTable) {
  const orders = await this.env.database.allOrders();
  assert.ok(
    orders.some(({ id }) => id === this.theOrderId()),
    `the order the service answered with is not recorded, found ${JSON.stringify(orders)}`,
  );
  const recorded = orders.map(({ sku, quantity, status }) => ({ sku, quantity, status }));
  const expected = table.hashes().map(({ sku, quantity, status }) => ({ sku, quantity: Number(quantity), status }));
  assert.deepEqual(inAnyOrder(recorded), inAnyOrder(expected));
});

Then('the order is recorded at {float} per unit', async function (this: OrdersWorld, price: number) {
  assert.equal((await theOrder(this)).unitPrice, toCents(price));
});

Then('the order is recorded gift wrapped', async function (this: OrdersWorld) {
  assert.equal((await theOrder(this)).packaging, 'GIFT_WRAPPED');
});

Then('no order is recorded', async function (this: OrdersWorld) {
  assert.deepEqual((await this.env.database.snapshot()).orders, this.snapshotBeforeAction().orders);
});

Then('the order {string} is now {string}', async function (this: OrdersWorld, orderId: string, status: string) {
  assert.equal((await existingOrder(this, orderId)).status, status);
});

Then('the order {string} is now hidden', async function (this: OrdersWorld, orderId: string) {
  assert.equal((await existingOrder(this, orderId)).visibility, 'HIDDEN');
});

// Refunded means both: the provider paid the customer back, and the order says so.
Then('the order {string} is refunded', async function (this: OrdersWorld, orderId: string) {
  assert.equal((await existingOrder(this, orderId)).status, 'REFUNDED');
  const refunds = await this.env.partners.refundRequests();
  assert.deepEqual(refunds.map(({ body }) => body), [{ orderId }]);
});

Then('no order is changed', async function (this: OrdersWorld) {
  assert.deepEqual(await this.env.database.snapshot(), this.snapshotBeforeAction());
});

Then('the audit trail records the order as {string}', async function (this: OrdersWorld, status: string) {
  const events = await this.env.database.auditEventsOf(this.theOrderId());
  assert.ok(events.includes(status), `the audit trail of the order holds ${JSON.stringify(events)}`);
});

// A place order step creates exactly one order, the one the service answered with.
async function theOnlyRecordedOrder(world: OrdersWorld): Promise<OrderRow> {
  const orders = await world.env.database.allOrders();
  assert.equal(orders.length, 1, `expected one recorded order, found ${JSON.stringify(orders)}`);
  assert.equal(orders[0]!.id, world.theOrderId(), 'the recorded order is not the one the service answered with');
  return orders[0]!;
}

function theOrder(world: OrdersWorld): Promise<OrderRow> {
  return existingOrder(world, world.theOrderId());
}

async function existingOrder(world: OrdersWorld, orderId: string): Promise<OrderRow> {
  const order = await world.env.database.find(orderId);
  assert.ok(order !== undefined, `no order ${orderId} is recorded`);
  return order;
}

// The table lists orders as a set: the database sorts them by id, which the service draws at random.
function inAnyOrder<T>(rows: readonly T[]): T[] {
  return [...rows].sort((first, second) => JSON.stringify(first).localeCompare(JSON.stringify(second)));
}
