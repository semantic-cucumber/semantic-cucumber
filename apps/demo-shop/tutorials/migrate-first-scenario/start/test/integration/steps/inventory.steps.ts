import assert from 'node:assert/strict';

import { Given, Then } from '@cucumber/cucumber';

import { recordedRequests, stubFailure } from '../support/wiremock';

interface Reservation {
  readonly sku: string;
  readonly quantity: number;
}

Given(/^inventory is down$/, async function () {
  await stubFailure('POST', '/reservations', 500);
});

Then(/^inventory received a reservation of (\d+) "([^"]*)"$/, async function (quantity: string, sku: string) {
  const reservations = (await recordedRequests('POST', '/reservations')).map(({ body }) => body as Reservation);
  const expected = { sku, quantity: Number(quantity) };
  assert.ok(
    reservations.some((reservation) => reservation.sku === expected.sku && reservation.quantity === expected.quantity),
    `no reservation of ${JSON.stringify(expected)} among ${JSON.stringify(reservations)}`,
  );
});
