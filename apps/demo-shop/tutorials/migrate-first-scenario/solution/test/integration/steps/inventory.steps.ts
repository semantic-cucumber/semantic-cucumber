import assert from 'node:assert/strict';

import { Given, Then } from '@semantic-cucumber/cucumber';

import { inventory } from '../semantics/systems/inventory';
import { recordedRequests, stubFailure } from '../support/wiremock';

interface Reservation {
  readonly sku: string;
  readonly quantity: number;
}

Given.Fact('inventory is down')
  .applyIn(inventory.reserveStock, (reserveStock) => reserveStock.unavailable())
  .forLegacyScenarios(async () => {
    await stubFailure('POST', '/reservations', 500);
  });

Then('inventory received a reservation of {int} {string}', async function (quantity: string, sku: string) {
  const reservations = (await recordedRequests('POST', '/reservations')).map(({ body }) => body as Reservation);
  const expected = { sku, quantity: Number(quantity) };
  assert.ok(
    reservations.some((reservation) => reservation.sku === expected.sku && reservation.quantity === expected.quantity),
    `no reservation of ${JSON.stringify(expected)} among ${JSON.stringify(reservations)}`,
  );
});
