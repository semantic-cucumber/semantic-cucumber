import { Given, type DataTable } from '@cucumber/cucumber';

import { customerIdOf } from '../support/actors.ts';
import { placedAt } from '../support/dates.ts';
import type { OrdersWorld } from '../support/world.ts';

Given('{actor} has an order {string} that is {string}', async function (this: OrdersWorld, name: string, orderId: string, status: string) {
  await this.env.database.insert({ id: orderId, customer: customerIdOf(name), status });
});

Given('an order {string} placed by {string}', async function (this: OrdersWorld, orderId: string, name: string) {
  await this.env.database.insert({ id: orderId, customer: customerIdOf(name), status: 'CONFIRMED' });
});

Given('{actor} placed these orders:', async function (this: OrdersWorld, name: string, table: DataTable) {
  for (const row of table.hashes()) {
    await this.env.database.insert({
      id: row['id']!,
      customer: customerIdOf(name),
      status: row['status']!,
      placed_at: placedAt(row['placed_at']),
      visibility: row['visibility'],
    });
  }
});

Given(
  '{actor} placed the order {string} under the idempotency key {string}',
  async function (this: OrdersWorld, name: string, orderId: string, key: string) {
    await this.env.database.insert({ id: orderId, customer: customerIdOf(name), status: 'CONFIRMED', quantity: 2, idempotency_key: key });
  },
);

// Having paid means the provider holds a payment it can give back.
Given('{actor} paid the order {string}, since cancelled', async function (this: OrdersWorld, name: string, orderId: string) {
  await this.env.database.insert({ id: orderId, customer: customerIdOf(name), status: 'CANCELLED' });
  await this.env.partners.paymentProviderRefunds();
});
