import assert from 'node:assert/strict';

import { Given, Then, When } from '@cucumber/cucumber';

import type { InventoryWorld } from '../support/inventory-world';
import type { StockRow } from '../support/stock-database';
import { testInfrastructure, type StockEvent } from '../support/test-infrastructure';
import { waitUntil } from '../support/wait-until';
import { ACTOR, phrase, QUOTED, SKU } from './patterns';

type StockLevel = { sku: string; available: number; expectedBack?: string };

// Long enough for an event published before the answer to reach the suite's consumer.
const QUIET_PERIOD_MILLISECONDS = 500;

function rowOf(rows: StockRow[], sku: string): StockRow {
  const row = rows.find((candidate) => candidate.sku === sku);
  assert.ok(row !== undefined, `No stock row for ${sku} among ${JSON.stringify(rows)}`);
  return row;
}

async function stockChange(world: InventoryWorld, sku: string): Promise<{ before: StockRow; after: StockRow }> {
  return { before: rowOf(world.stockBeforeRequest(), sku), after: rowOf(await testInfrastructure().database.readStock(), sku) };
}

function levelsShown(world: InventoryWorld): StockLevel[] {
  return world.response().body as StockLevel[];
}

async function announcement(description: string, matches: (event: { type: string; payload: Record<string, unknown> }) => boolean): Promise<void> {
  const { stockEvents } = testInfrastructure();
  await waitUntil(() => stockEvents.received.some(matches), description);
}

Given(phrase(`the warehouse holds (\\d+) units? of ${SKU}`), async (units: string, sku: string) => {
  await testInfrastructure().database.holds(sku, Number(units));
});

Given(phrase(`the warehouse holds no unit of ${SKU}, expected back on ${QUOTED}`), async (sku: string, day: string) => {
  await testInfrastructure().database.holds(sku, 0, day);
});

When(
  phrase(`${ACTOR} reserves (\\d+) ${SKU} for the order ${QUOTED} of ${QUOTED}`),
  async function (this: InventoryWorld, name: string, quantity: string, sku: string, orderId: string, customer: string) {
    await this.requestAs(name, 'POST', '/reservations', { orderId, customer, sku, quantity: Number(quantity) });
  },
);

When(
  phrase(`${ACTOR} releases (\\d+) ${SKU} of the order ${QUOTED}`),
  async function (this: InventoryWorld, name: string, quantity: string, sku: string, orderId: string) {
    await this.requestAs(name, 'POST', '/releases', { orderId, sku, quantity: Number(quantity) });
  },
);

When(phrase(`${ACTOR} reads the stock of ${QUOTED}`), async function (this: InventoryWorld, name: string, skus: string) {
  await this.requestAs(name, 'GET', `/stock?skus=${skus}`);
});

When(phrase(`${ACTOR} takes delivery of (\\d+) ${SKU}`), async function (this: InventoryWorld, name: string, quantity: string, sku: string) {
  await this.requestAs(name, 'POST', '/restocks', { sku, quantity: Number(quantity) });
});

When(phrase(`${ACTOR} announces ${SKU} back on ${QUOTED}`), async function (this: InventoryWorld, name: string, sku: string, day: string) {
  await this.requestAs(name, 'POST', '/restocks', { sku, expectedBack: day });
});

Then(phrase(`${ACTOR} receives (\\d+)`), function (this: InventoryWorld, _name: string, status: string) {
  assert.equal(this.response().status, Number(status), `Body: ${JSON.stringify(this.response().body)}`);
});

Then(phrase(`${ACTOR} is shown (\\d+) units? of ${SKU}`), function (this: InventoryWorld, _name: string, units: string, sku: string) {
  assert.ok(
    levelsShown(this).some((level) => level.sku === sku && level.available === Number(units)),
    `No ${units} units of ${sku} in ${JSON.stringify(levelsShown(this))}`,
  );
});

Then(phrase(`${ACTOR} is shown ${SKU} expected back on ${QUOTED}`), function (this: InventoryWorld, _name: string, sku: string, day: string) {
  assert.ok(
    levelsShown(this).some((level) => level.sku === sku && level.expectedBack === day),
    `No ${sku} expected back on ${day} in ${JSON.stringify(levelsShown(this))}`,
  );
});

Then(phrase(`${ACTOR} is shown nothing of ${SKU}`), function (this: InventoryWorld, _name: string, sku: string) {
  assert.deepStrictEqual(levelsShown(this).filter((level) => level.sku === sku), []);
});

Then(phrase(`${ACTOR} is told the stock is ${QUOTED}`), function (this: InventoryWorld, _name: string, outcome: string) {
  assert.deepStrictEqual(this.response().body, { outcome });
});

Then(phrase(`the next delivery of ${SKU} is expected on ${QUOTED}`), async function (this: InventoryWorld, sku: string, day: string) {
  const { after } = await stockChange(this, sku);
  assert.equal(after.expected_back, day);
});

Then(
  phrase(`the stock of ${SKU} rises from (\\d+) to (\\d+), no delivery expected any more`),
  async function (this: InventoryWorld, sku: string, from: string, to: string) {
    const { before, after } = await stockChange(this, sku);
    assert.deepStrictEqual([before.available, after.available, after.expected_back], [Number(from), Number(to), null]);
  },
);

Then(phrase(`the stock of ${SKU} (?:rises|drops) from (\\d+) to (\\d+)`), async function (this: InventoryWorld, sku: string, from: string, to: string) {
  const { before, after } = await stockChange(this, sku);
  assert.deepStrictEqual([before.available, after.available], [Number(from), Number(to)]);
});

Then('the stock is untouched', async function (this: InventoryWorld) {
  assert.deepStrictEqual(await testInfrastructure().database.readStock(), this.stockBeforeRequest());
});

// inventory publishes before answering, but the suite's consumer receives the message a little later.
Then(phrase(`inventory announces that ${SKU} is back in stock with (\\d+) units?`), async (sku: string, available: string) => {
  const replenished = (event: StockEvent) =>
    event.type === 'StockReplenished' && event.payload['sku'] === sku && event.payload['available'] === Number(available);
  await announcement(`${sku} is announced back in stock`, replenished);
  assert.equal(testInfrastructure().stockEvents.received.filter(replenished).length, 1, `${sku} is announced back in stock more than once`);
});

Then(phrase(`inventory announces that the order ${QUOTED} is confirmed`), async (orderId: string) => {
  await announcement(`the order ${orderId} is announced confirmed`, (event) => event.type === 'OrderConfirmed' && event.payload['orderId'] === orderId);
});

Then(
  phrase(`inventory announces a shortage for the order ${QUOTED}: (\\d+) requested, (\\d+) available`),
  async (orderId: string, requested: string, available: string) => {
    await announcement(`a shortage is announced for ${orderId}`, (event) =>
      event.type === 'StockShortage' &&
      event.payload['orderId'] === orderId &&
      event.payload['requested'] === Number(requested) &&
      event.payload['available'] === Number(available),
    );
  },
);

Then('inventory announces nothing', async () => {
  await new Promise((resolve) => setTimeout(resolve, QUIET_PERIOD_MILLISECONDS));
  assert.deepStrictEqual(testInfrastructure().stockEvents.received, []);
});
